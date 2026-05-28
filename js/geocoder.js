// 정밀 지오코딩 — Kakao REST API (primary) + Nominatim (fallback)
// 캐시: sessionStorage (탭 닫으면 초기화)

// ─── 캐시 ────────────────────────────────────────────────────
let _cache = {};
try { _cache = JSON.parse(sessionStorage.getItem('_geoCache') || '{}'); } catch(e) {}
function _saveCache() {
  try { sessionStorage.setItem('_geoCache', JSON.stringify(_cache)); } catch(e) {}
}

// ─── 카카오 REST API 키 ───────────────────────────────────────
const _DEFAULT_KAKAO_KEY = '665c3a3b10292afb05411a6cd25599da';

function getKakaoKey() {
  return localStorage.getItem('kakaoRestApiKey') || _DEFAULT_KAKAO_KEY;
}
function setKakaoKey(key) {
  if (key.trim()) localStorage.setItem('kakaoRestApiKey', key.trim());
}

// ─── 시군구 폴백 좌표 ─────────────────────────────────────────
function _sigunguFallback(lawdCd) {
  for (const sidoCd of Object.keys(SIGUNGU_MAP)) {
    const sg = (SIGUNGU_MAP[sidoCd] || []).find(s => s.code === lawdCd);
    if (sg) return { lat: sg.lat, lng: sg.lng };
  }
  return { lat: 37.5665, lng: 126.9780 };
}

// ─── 카카오 Local API ─────────────────────────────────────────
async function _kakaoGeocode(address) {
  const key = getKakaoKey();
  if (!key) return null;
  try {
    const url = `https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(address)}&analyze_type=similar`;
    const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
    if (!res.ok) {
      if (res.status === 401) console.warn('[Geocoder] 카카오 API 키가 올바르지 않습니다.');
      return null;
    }
    const data = await res.json();
    const doc = data.documents?.[0];
    if (doc) return { lat: parseFloat(doc.y), lng: parseFloat(doc.x), source: 'kakao' };
  } catch (e) {
    console.warn('[Geocoder] 카카오 오류:', e.message);
  }
  return null;
}

// ─── Nominatim (rate-limited) ─────────────────────────────────
let _lastNominatimTime = 0;
async function _nominatimGeocode(query) {
  const gap = 1100 - (Date.now() - _lastNominatimTime);
  if (gap > 0) await new Promise(r => setTimeout(r, gap));
  _lastNominatimTime = Date.now();
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&countrycodes=kr`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'ko' } });
    const data = await res.json();
    if (data.length > 0) return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), source: 'nominatim' };
  } catch (e) {}
  return null;
}

// ─── 단일 주소 지오코딩 (캐시 활용) ──────────────────────────────
// cacheKey = "법정동|지번"  →  같은 건물 = 같은 좌표
async function geocodeOne(sidoName, sigunguName, dongName, jibun, lawdCd) {
  const cacheKey = `${sidoName}|${sigunguName}|${dongName}|${jibun}`;
  if (_cache[cacheKey]) return { ..._cache[cacheKey] };

  const fullAddr = `${sidoName} ${sigunguName} ${dongName} ${jibun}`;
  const dongAddr = `${sidoName} ${sigunguName} ${dongName}`;
  const dongKey  = `${sidoName}|${sigunguName}|${dongName}|_dong_`;

  let coords = null;

  // 1. Kakao — 전체 주소 (지번 포함)
  if (getKakaoKey()) {
    coords = await _kakaoGeocode(jibun ? fullAddr : dongAddr);
  }

  // 2. Nominatim — 전체 주소 시도
  if (!coords && jibun) {
    coords = await _nominatimGeocode(fullAddr);
  }

  // 3. Nominatim — 동 단위 (캐시 재사용)
  if (!coords) {
    if (_cache[dongKey]) {
      coords = { ..._cache[dongKey] };
    } else {
      coords = await _nominatimGeocode(dongAddr);
      if (coords) { _cache[dongKey] = coords; _saveCache(); }
    }
  }

  // 4. 시군구 중심점 폴백
  if (!coords) coords = _sigunguFallback(lawdCd);

  _cache[cacheKey] = coords;
  _saveCache();
  return { ...coords };
}

// ─── 미세 오프셋 (같은 지번 내 여러 건 분리) ──────────────────────
// 랜덤이 아닌 결정론적 오프셋 — 같은 index = 항상 같은 위치
function _deterministicOffset(base, idx, total) {
  if (total <= 1) return base;
  const step = 0.00003; // ~3m
  const angle = (2 * Math.PI * idx) / total;
  return {
    lat: base.lat + Math.cos(angle) * step,
    lng: base.lng + Math.sin(angle) * step * 1.4,
    source: base.source,
  };
}

// ─── 배치 지오코딩 (전체 items) ────────────────────────────────
// 같은 (dong, jibun) = 같은 건물 → geocode 1회
async function geocodeItems(items, lawdCd, sidoName, sigunguName, onProgress) {
  // 유니크 (dong, jibun) 목록
  const uniquePairs = [
    ...new Map(items.map(it => [`${it.dong}|${it.jibun}`, { dong: it.dong, jibun: it.jibun }])).values()
  ];

  const coordMap = {};
  let done = 0;

  for (const { dong, jibun } of uniquePairs) {
    const key = `${dong}|${jibun}`;
    coordMap[key] = await geocodeOne(sidoName, sigunguName, dong, jibun, lawdCd);
    done++;
    if (onProgress) onProgress(done, uniquePairs.length);
  }

  // 같은 지번 내 여러 레코드 카운팅 (층수별 분산)
  const groupCount  = {};
  const groupIndex  = {};
  const keyOf = it => `${it.dong}|${it.jibun}`;

  // 먼저 그룹 크기 계산
  items.forEach(it => { groupCount[keyOf(it)] = (groupCount[keyOf(it)] || 0) + 1; });
  items.forEach(it => { groupIndex[keyOf(it)] = 0; });

  return items.map(it => {
    const key  = keyOf(it);
    const base = coordMap[key] || _sigunguFallback(lawdCd);
    const idx  = groupIndex[key]++;
    const pos  = _deterministicOffset(base, idx, groupCount[key]);
    return { ...it, lat: pos.lat, lng: pos.lng, _geoSource: pos.source || 'fallback' };
  });
}
