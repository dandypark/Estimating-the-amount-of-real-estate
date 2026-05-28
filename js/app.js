// 메인 컨트롤러

let _allData = [];
let _allGeoItems = [];
let _lastSummaryStats = null;
let _searchController = null;

// ─── 초기화 ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initMap('map');
  initTableEvents();
  initRegionSelects();
  initFilterEvents();
  initTabEvents();
  initKakaoKeyUI();
  setDefaultPeriod();
  initDataFilter();
});

// ─── 지역 셀렉트 ────────────────────────────────────────────
function initRegionSelects() {
  const sidoEl    = document.getElementById('sido-select');
  const sigunguEl = document.getElementById('sigungu-select');
  const dongEl    = document.getElementById('dong-select');

  SIDO_LIST.forEach(({ code, name }) => sidoEl.appendChild(new Option(name, code)));

  sidoEl.addEventListener('change', () => {
    sigunguEl.innerHTML = '<option value="">-- 선택 --</option>';
    dongEl.innerHTML    = '<option value="">전체</option>';
    dongEl.disabled     = true;
    sigunguEl.disabled  = true;

    const sidoCd = sidoEl.value;
    if (!sidoCd) { checkSearchReady(); return; }

    (SIGUNGU_MAP[sidoCd] || []).forEach(({ code, name }) =>
      sigunguEl.appendChild(new Option(name, code))
    );
    sigunguEl.disabled = false;
    checkSearchReady();
  });

  sigunguEl.addEventListener('change', async () => {
    dongEl.innerHTML = '<option value="">불러오는 중...</option>';
    dongEl.disabled  = true;
    checkSearchReady();

    const lawdCd = sigunguEl.value;
    if (!lawdCd) return;

    // 지도 중심 이동
    const info = getSigunguInfo(lawdCd);
    if (info.sigungu) centerMap(info.sigungu.lat, info.sigungu.lng, 13);

    // 동 목록 비동기 로딩
    await loadDongList(lawdCd);
  });

  // 동 변경 시 데이터 필터 패널과 연동
  dongEl.addEventListener('change', () => {
    if (_allData.length > 0) {
      const dfDong = document.getElementById('df-dong');
      if (dfDong) dfDong.value = dongEl.value || '';
      applyDataFilters();
    }
  });
}

// ─── 동 목록 로딩 (시군구 선택 직후) ───────────────────────────
async function loadDongList(lawdCd) {
  const dongEl = document.getElementById('dong-select');
  dongEl.innerHTML = '<option value="">불러오는 중...</option>';
  dongEl.disabled  = true;

  const dongs = new Set();
  const now   = new Date();

  // 최근 3개월 × 매매/전월세 4개 API 병렬 조회 → 동 목록 수집
  const requests = [];
  for (let i = 0; i < 3; i++) {
    const d  = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    for (const key of Object.keys(ENDPOINTS)) {
      requests.push(
        fetchOnePage(ENDPOINTS[key], lawdCd, ym, 1, 999)
          .then(({ list }) => list.forEach(item => {
            const dong = (item.umdNm || '').trim();
            if (dong) dongs.add(dong);
          }))
          .catch(() => {})
      );
    }
  }

  await Promise.all(requests);

  const dongList = [...dongs].sort((a, b) => a.localeCompare(b, 'ko'));
  dongEl.innerHTML = '<option value="">전체</option>';
  dongList.forEach(d => dongEl.appendChild(new Option(d, d)));
  dongEl.disabled = dongList.length === 0;
}

// ─── 동 필터 — 데이터 필터 패널로 위임 ──────────────────────
function filterByDong(dong) {
  const dfDong = document.getElementById('df-dong');
  if (dfDong && dong) dfDong.value = dong;
  else if (dfDong) dfDong.value = '';
  applyDataFilters();
}

// ─── 필터 이벤트 ────────────────────────────────────────────
function initFilterEvents() {
  // 거래 기간 토글
  document.querySelectorAll('input[name="periodType"]').forEach(r => {
    r.addEventListener('change', () => {
      const isRecent = r.value === 'recent';
      document.getElementById('period-recent').style.display = isRecent ? '' : 'none';
      document.getElementById('period-range').style.display  = isRecent ? 'none' : '';
    });
  });

  // 면적 단위 토글
  document.querySelectorAll('.area-unit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.area-unit-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateAreaHint();
    });
  });

  document.getElementById('area-from').addEventListener('input', updateAreaHint);
  document.getElementById('area-to').addEventListener('input', updateAreaHint);

  // 건물유형 / 거래유형 체크박스
  document.querySelectorAll('input[name="buildingType"], input[name="tradeType"]').forEach(cb => {
    cb.addEventListener('change', checkSearchReady);
  });

  // 조회 버튼
  document.getElementById('search-btn').addEventListener('click', doSearch);

  // 엑셀 다운로드
  document.getElementById('export-btn').addEventListener('click', () => {
    const data = getFilteredData();
    const sidoEl = document.getElementById('sido-select');
    const sgEl   = document.getElementById('sigungu-select');
    const name   = `${sidoEl.options[sidoEl.selectedIndex]?.text || ''}_${sgEl.options[sgEl.selectedIndex]?.text || ''}_실거래가.xlsx`;
    exportToExcel(data, name);
  });

  // 선택 지도표시 버튼
  document.getElementById('show-selected-btn').addEventListener('click', showSelectedOnMap);

  // 경매 분석 입력
  document.getElementById('auction-area').addEventListener('input', calcAuction);
  document.getElementById('auction-deposit').addEventListener('input', calcAuction);
}

// ─── 탭 이벤트 ──────────────────────────────────────────────
function initTabEvents() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      if (btn.dataset.tab === 'map' && _map) {
        setTimeout(() => _map.invalidateSize(), 100);
      }
    });
  });
}

// ─── 기간 기본값 ─────────────────────────────────────────────
function setDefaultPeriod() {
  const now = new Date();
  const toYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const fromDate = new Date(now);
  fromDate.setFullYear(fromDate.getFullYear() - 2);
  const fromYm = `${fromDate.getFullYear()}-${String(fromDate.getMonth() + 1).padStart(2, '0')}`;

  document.getElementById('period-to').value = toYm;
  document.getElementById('period-from').value = fromYm;
  document.getElementById('period-to').max = toYm;
  document.getElementById('period-from').max = toYm;
}

// ─── 면적 힌트 ───────────────────────────────────────────────
function updateAreaHint() {
  const unit = document.querySelector('.area-unit-btn.active')?.dataset.unit;
  const from = parseFloat(document.getElementById('area-from').value);
  const to   = parseFloat(document.getElementById('area-to').value);
  const hint = document.querySelector('.area-hint');
  if (!hint) return;

  if (unit === 'py' && (from || to)) {
    const f = from ? (from * 3.305785).toFixed(1) : '';
    const t = to   ? (to   * 3.305785).toFixed(1) : '';
    hint.textContent = `= ${f || '?'} ~ ${t || '?'} ㎡`;
  } else if (unit === 'm2' && (from || to)) {
    const f = from ? (from / 3.305785).toFixed(1) : '';
    const t = to   ? (to   / 3.305785).toFixed(1) : '';
    hint.textContent = `= ${f || '?'} ~ ${t || '?'} 평`;
  } else {
    hint.textContent = '';
  }
}

// ─── 조회 활성화 체크 ────────────────────────────────────────
function checkSearchReady() {
  const hasSigungu = !!document.getElementById('sigungu-select').value;
  const hasBType = [...document.querySelectorAll('input[name="buildingType"]:checked')].length > 0;
  const hasTType = [...document.querySelectorAll('input[name="tradeType"]:checked')].length > 0;
  document.getElementById('search-btn').disabled = !(hasSigungu && hasBType && hasTType);
}

// ─── 메인 조회 ──────────────────────────────────────────────
async function doSearch() {
  const lawdCd = document.getElementById('sigungu-select').value;
  if (!lawdCd) return;

  const buildingTypes = [...document.querySelectorAll('input[name="buildingType"]:checked')].map(c => c.value);
  const tradeTypes    = [...document.querySelectorAll('input[name="tradeType"]:checked')].map(c => c.value);
  const { startYm, endYm } = getPeriod();
  const areaRange   = getAreaRangeM2();
  const buildRange  = getBuildYearRange();

  const info = getSigunguInfo(lawdCd);
  const sidoName    = info.sido?.name || '';
  const sigunguName = info.sigungu?.name || '';

  _searchController = new AbortController();
  setLoading(true, '데이터 조회 중...');

  // 검색 전 선택된 동 값 보존
  const dongEl      = document.getElementById('dong-select');
  const selectedDong = dongEl.value || null;

  try {
    const raw = await fetchRealEstate({
      buildingTypes, tradeTypes, lawdCd, startYm, endYm,
      signal: _searchController.signal,
      onProgress: (done, total) => {
        setLoadingProgress(done / total, `API 조회 중... ${done}/${total}`);
      }
    });

    // 클라이언트 필터 (건축년도, 면적) → _allData, _uid 부여
    _allData = raw
      .filter(d => {
        if (buildRange.from && d.buildYear && d.buildYear < buildRange.from) return false;
        if (buildRange.to   && d.buildYear && d.buildYear > buildRange.to)   return false;
        if (areaRange.from  && d.area < areaRange.from) return false;
        if (areaRange.to    && d.area > areaRange.to)   return false;
        return true;
      })
      .map((d, i) => ({ ...d, _uid: i }));

    // 동 필터 적용 (선택된 동이 있으면)
    const displayData = selectedDong
      ? _allData.filter(d => d.dong === selectedDong)
      : _allData;

    setTableData(displayData);
    document.getElementById('export-btn').disabled = displayData.length === 0;
    renderSummary(calcSummary(displayData));

    // 결과 내 필터 패널 초기화 및 표시 (검색 결과 기준으로)
    resetDataFilter();
    showDataFilterPanel(displayData);

    // 동 드롭다운: 결과에 있는 동만 남기고, 기존 선택값 복원
    const resultDongs = [...new Set(_allData.map(d => d.dong))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko'));
    dongEl.innerHTML = '<option value="">전체</option>';
    resultDongs.forEach(d => dongEl.appendChild(new Option(d, d)));
    if (selectedDong && resultDongs.includes(selectedDong)) dongEl.value = selectedDong;
    dongEl.disabled = false;

    // 지도 지오코딩 — 전체 _allData 기준 (동 필터 변경 후에도 선택 지도표시 활용 가능)
    const uniqueBuildings = new Set(_allData.map(d => `${d.dong}|${d.jibun}`)).size;
    const geoMode = getKakaoKey() ? '카카오 정밀' : 'Nominatim';
    setLoadingProgress(0, `위치 조회 중... 0/${uniqueBuildings}건물 [${geoMode}]`);
    _allGeoItems = await geocodeItems(
      _allData, lawdCd, sidoName, sigunguName,
      (done, total) => setLoadingProgress(done / total, `위치 조회 중... ${done}/${total}건물 [${geoMode}]`)
    );

    // 지도 마커는 현재 표시 중인 데이터만
    const displayUids = new Set(displayData.map(d => d._uid));
    addMarkersToMap(_allGeoItems.filter(d => displayUids.has(d._uid)));
    document.getElementById('map-legend').style.display = '';

    const dongLabel = selectedDong ? ` (${selectedDong})` : '';
    const infoEl = document.getElementById('search-info');
    infoEl.innerHTML = `<span class="ok">✓ ${displayData.length.toLocaleString()}건 조회 완료${dongLabel}</span>`;

    // 데이터 탭으로 자동 전환
    document.querySelector('.tab-btn[data-tab="table"]').click();

  } catch (e) {
    const infoEl = document.getElementById('search-info');
    if (e.name === 'AbortError') {
      infoEl.innerHTML = `<span class="err">조회가 중단되었습니다.</span>`;
    } else {
      console.error(e);
      infoEl.innerHTML = `<span class="err">오류: ${e.message}</span>`;
      alert(`조회 중 오류가 발생했습니다.\n${e.message}\n\nCORS 오류라면 api.js의 CORS_PROXY 설정을 확인해주세요.`);
    }
  } finally {
    setLoading(false);
    _searchController = null;
  }
}

// ─── 요약 통계 계산 ─────────────────────────────────────────
function calcSummary(data) {
  const tradeItems  = data.filter(d => d.tradeType === 'trade' && d.price && d.area);
  const jeonseItems = data.filter(d => d.tradeType === 'rent' && (!d.rent || d.rent === 0) && d.deposit && d.area);
  const wolseItems  = data.filter(d => d.tradeType === 'rent' && d.rent && d.rent > 0 && d.area);

  const tradePerM2  = tradeItems.length
    ? tradeItems.reduce((s, d) => s + d.price / d.area, 0) / tradeItems.length
    : null;
  const jeonsePerM2 = jeonseItems.length
    ? jeonseItems.reduce((s, d) => s + d.deposit / d.area, 0) / jeonseItems.length
    : null;
  const wolsePerM2  = wolseItems.length
    ? wolseItems.reduce((s, d) => s + (d.deposit + d.rent * 100) / d.area, 0) / wolseItems.length
    : null;

  return {
    tradePerM2,  tradeCount:  tradeItems.length,
    jeonsePerM2, jeonseCount: jeonseItems.length,
    wolsePerM2,  wolseCount:  wolseItems.length,
  };
}

// ─── 요약 패널 렌더링 ────────────────────────────────────────
function renderSummary(stats) {
  _lastSummaryStats = stats;
  const panel = document.getElementById('summary-panel');
  if (!panel) return;

  if (!stats.tradeCount && !stats.jeonseCount && !stats.wolseCount) {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = '';

  const fmt = val => val !== null ? `${Math.round(val).toLocaleString()}만원` : '-';

  document.getElementById('sum-trade-per-m2').textContent  = fmt(stats.tradePerM2);
  document.getElementById('sum-trade-count').textContent   = stats.tradeCount  ? `${stats.tradeCount.toLocaleString()}건` : '';
  document.getElementById('sum-jeonse-per-m2').textContent = fmt(stats.jeonsePerM2);
  document.getElementById('sum-jeonse-count').textContent  = stats.jeonseCount ? `${stats.jeonseCount.toLocaleString()}건` : '';
  document.getElementById('sum-wolse-per-m2').textContent  = fmt(stats.wolsePerM2);
  document.getElementById('sum-wolse-count').textContent   = stats.wolseCount  ? `${stats.wolseCount.toLocaleString()}건` : '';

  // 면적 입력값이 있으면 경매 분석 재계산
  calcAuction();
}

// ─── 경매 분석 계산 ─────────────────────────────────────────
function calcAuction() {
  const stats   = _lastSummaryStats;
  const area    = parseFloat(document.getElementById('auction-area')?.value);
  const deposit = parseFloat(document.getElementById('auction-deposit')?.value);

  const fmtWon = val => {
    if (!val || val <= 0) return '-';
    if (val >= 10000) {
      const eok = Math.floor(val / 10000);
      const man = val % 10000;
      return man > 0 ? `${eok}억 ${man.toLocaleString()}만원` : `${eok}억원`;
    }
    return `${val.toLocaleString()}만원`;
  };

  const calcVal = perM2 => (perM2 && area > 0) ? Math.round(perM2 * area) : null;

  document.getElementById('auction-trade').textContent  = fmtWon(calcVal(stats?.tradePerM2));
  document.getElementById('auction-jeonse').textContent = fmtWon(calcVal(stats?.jeonsePerM2));
  document.getElementById('auction-wolse').textContent  = fmtWon(calcVal(stats?.wolsePerM2));

  // 보증금 입력 시 — 보증금 차감 월세 계산
  const wrap    = document.getElementById('auction-rent-result-wrap');
  const rentEl  = document.getElementById('auction-rent-by-deposit');
  const wolseEquiv = calcVal(stats?.wolsePerM2); // 면적 기준 환산전세가 (만원)

  if (wolseEquiv !== null && area > 0 && deposit >= 0 && !isNaN(deposit)) {
    wrap.style.display = '';
    const monthlyRent = Math.round((wolseEquiv - deposit) / 100); // 만원/월
    if (monthlyRent <= 0) {
      rentEl.textContent = '전세로 가능';
      rentEl.style.color = '#2e7d32';
    } else {
      rentEl.textContent = `${monthlyRent.toLocaleString()}만원/월`;
      rentEl.style.color = '#7b1fa2';
    }
  } else {
    wrap.style.display = 'none';
  }
}

// ─── 선택 항목 지도표시 ──────────────────────────────────────
function showSelectedOnMap() {
  const selectedItems = getSelectedItems();
  if (selectedItems.length === 0) return;

  // 선택된 _uid 집합
  const selectedUids = new Set(selectedItems.map(d => d._uid));

  // _allGeoItems에서 선택된 항목만 필터
  const geoFiltered = _allGeoItems.filter(d => selectedUids.has(d._uid));

  if (geoFiltered.length > 0) addMarkersToMap(geoFiltered);

  // 지도 탭으로 전환
  document.querySelector('.tab-btn[data-tab="map"]').click();
}

// ─── 기간 파싱 ───────────────────────────────────────────────
function getPeriod() {
  const isRecent = document.querySelector('input[name="periodType"]:checked')?.value === 'recent';
  if (isRecent) {
    const years = parseInt(document.getElementById('recent-years').value) || 2;
    const now = new Date();
    const endYm   = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const fromDate = new Date(now);
    fromDate.setFullYear(fromDate.getFullYear() - years);
    const startYm = `${fromDate.getFullYear()}${String(fromDate.getMonth() + 1).padStart(2, '0')}`;
    return { startYm, endYm };
  } else {
    const from = document.getElementById('period-from').value.replace('-', '');
    const to   = document.getElementById('period-to').value.replace('-', '');
    return { startYm: from, endYm: to };
  }
}

// ─── 면적 범위 (㎡) ──────────────────────────────────────────
function getAreaRangeM2() {
  const unit = document.querySelector('.area-unit-btn.active')?.dataset.unit || 'm2';
  const from = parseFloat(document.getElementById('area-from').value) || null;
  const to   = parseFloat(document.getElementById('area-to').value)   || null;
  if (unit === 'py') {
    return {
      from: from ? from * 3.305785 : null,
      to:   to   ? to   * 3.305785 : null,
    };
  }
  return { from, to };
}

// ─── 건축년도 범위 ────────────────────────────────────────────
function getBuildYearRange() {
  return {
    from: parseInt(document.getElementById('build-year-from').value) || null,
    to:   parseInt(document.getElementById('build-year-to').value)   || null,
  };
}

// ─── 로딩 UI ─────────────────────────────────────────────────
function setLoading(visible, msg = '') {
  const overlay = document.getElementById('loading-overlay');
  overlay.style.display = visible ? 'flex' : 'none';
  if (msg) document.getElementById('loading-msg').textContent = msg;
  if (!visible) {
    document.getElementById('loading-bar').style.width = '0%';
    document.getElementById('loading-msg').textContent = '';
  }
  document.getElementById('search-btn').disabled = visible;

  // 중단 버튼 연결
  const abortBtn = document.getElementById('abort-btn');
  if (abortBtn) {
    abortBtn.onclick = () => {
      if (_searchController) _searchController.abort();
    };
  }
}

function setLoadingProgress(ratio, msg) {
  document.getElementById('loading-bar').style.width = `${Math.round(ratio * 100)}%`;
  if (msg) document.getElementById('loading-msg').textContent = msg;
}

// ─── 카카오 API 키 UI ─────────────────────────────────────────
function initKakaoKeyUI() {
  const input   = document.getElementById('kakao-key-input');
  const saveBtn = document.getElementById('kakao-key-save');
  const status  = document.getElementById('kakao-key-status');

  const userKey = localStorage.getItem('kakaoRestApiKey');
  if (userKey) {
    input.placeholder = '사용자 키 저장됨 (변경하려면 새 키 입력)';
    status.textContent = '✓ 카카오 키 설정됨 — 지번 정밀 위치 사용 중';
    status.className = 'key-status ok';
  } else {
    input.placeholder = '다른 키로 변경하려면 입력';
    status.textContent = '✓ 기본 카카오 키 적용됨 — 지번 정밀 위치 사용 중';
    status.className = 'key-status ok';
  }

  saveBtn.addEventListener('click', () => {
    const key = input.value.trim();
    if (!key) return;
    setKakaoKey(key);
    input.value = '';
    input.placeholder = '사용자 키 저장됨 (변경하려면 새 키 입력)';
    status.textContent = '✓ 카카오 키 변경됨 — 지번 정밀 위치 사용 중';
    status.className = 'key-status ok';
    sessionStorage.removeItem('_geoCache');
  });
}
