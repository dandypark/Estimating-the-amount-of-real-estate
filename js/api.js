// 국토교통부 실거래가 API

const API_KEY = '2029d62769afe70bb952f9205fc01b69572f7b9c217f39f0082f956ca6308ec6';

const ENDPOINTS = {
  rhTrade:   'https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade',   // 연립다세대 매매
  offiTrade: 'https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade', // 오피스텔 매매
  rhRent:    'https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent',     // 연립다세대 전월세
  offiRent:  'https://apis.data.go.kr/1613000/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent', // 오피스텔 전월세
};

// CORS 프록시 (공공API CORS 오류 발생 시 활성화)
const CORS_PROXY = '';
// const CORS_PROXY = 'https://corsproxy.io/?';

async function fetchOnePage(endpoint, lawdCd, dealYmd, pageNo = 1, numOfRows = 999, signal) {
  const params = new URLSearchParams({
    serviceKey: API_KEY,
    LAWD_CD: lawdCd,
    DEAL_YMD: dealYmd,
    numOfRows: String(numOfRows),
    pageNo: String(pageNo),
    _type: 'json',
  });

  const url = `${CORS_PROXY}${endpoint}?${params.toString()}`;

  const res = await fetch(url, {
    headers: { 'Accept': 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const json = await res.json();
  const body = json?.response?.body;
  if (!body) throw new Error('응답 형식 오류');

  const totalCount = body.totalCount || 0;
  const items = body.items?.item;
  const list = !items ? [] : Array.isArray(items) ? items : [items];

  return { list, totalCount };
}

async function fetchAllPages(endpoint, lawdCd, dealYmd, signal) {
  const first = await fetchOnePage(endpoint, lawdCd, dealYmd, 1, 999, signal);
  let all = [...first.list];

  if (first.totalCount > 999) {
    const totalPages = Math.ceil(first.totalCount / 999);
    for (let p = 2; p <= totalPages; p++) {
      if (signal?.aborted) throw new DOMException('중단됨', 'AbortError');
      const { list } = await fetchOnePage(endpoint, lawdCd, dealYmd, p, 999, signal);
      all = all.concat(list);
    }
  }
  return all;
}

// 연도월 배열 생성 (YYYYMM 형식)
function buildYearMonthList(startYm, endYm) {
  const list = [];
  let [y, m] = [parseInt(startYm.slice(0, 4)), parseInt(startYm.slice(4, 6))];
  const [ey, em] = [parseInt(endYm.slice(0, 4)), parseInt(endYm.slice(4, 6))];
  while (y < ey || (y === ey && m <= em)) {
    list.push(`${y}${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return list;
}

// 원시 데이터 → 통일 형식으로 정규화
// API 실제 응답 필드명 (영문) 기준으로 처리
function normalizeItem(raw, buildingType, tradeType) {
  // 건물명: 연립다세대=mhouseNm, 오피스텔=offiNm
  const name    = (raw.mhouseNm || raw.offiNm || '').toString().trim();
  const sigungu = (raw.sggNm    || '').toString().trim();
  const dong    = (raw.umdNm    || '').toString().trim();
  const jibun   = (raw.jibun   !== undefined ? raw.jibun : '').toString().trim();

  const year  = raw.dealYear  ? String(raw.dealYear)  : '';
  const month = raw.dealMonth ? String(raw.dealMonth).padStart(2, '0') : '';
  const day   = raw.dealDay   ? String(raw.dealDay).padStart(2, '0')   : '??';
  const date  = year && month ? `${year}-${month}-${day}` : '';

  const area      = parseFloat(raw.excluUseAr || 0);
  const buildYear = parseInt(raw.buildYear)  || null;
  const floor     = (raw.floor !== undefined ? raw.floor : '').toString().trim();

  // 매매금액 — 쉼표 포함 문자열 or 숫자
  const priceStr = (raw.dealAmount || '').toString().replace(/,/g, '').trim();
  const price    = priceStr ? parseInt(priceStr) : null;

  // 보증금 / 월세
  const depositStr = (raw.deposit || '').toString().replace(/,/g, '').trim();
  const deposit    = depositStr && depositStr !== ' ' ? parseInt(depositStr) : null;
  const rent       = raw.monthlyRent !== undefined ? parseInt(raw.monthlyRent) || 0 : null;

  // 거래 취소 여부: cdealType === 'O'
  const isCancelled = (raw.cdealType || '').toString().trim() === 'O';

  // 하우스 구분 (다세대 / 연립 / 오피스텔)
  const houseType = (raw.houseType || '').toString().trim();

  return {
    buildingType, // 'offi' | 'rh'
    tradeType,    // 'trade' | 'rent'
    name, sigungu, dong, jibun, houseType,
    buildYear, floor, area,
    price, deposit, rent,
    date, year: parseInt(year) || null,
    isCancelled,
    _lawdCd: String(raw.sggCd || ''),
  };
}

// 메인 조회 함수
async function fetchRealEstate({ buildingTypes, tradeTypes, lawdCd, startYm, endYm, onProgress, signal }) {
  const ymList = buildYearMonthList(startYm, endYm);
  const total = buildingTypes.length * tradeTypes.length * ymList.length;
  let done = 0;
  const results = [];

  for (const bt of buildingTypes) {
    for (const tt of tradeTypes) {
      const endpointKey = bt === 'offi'
        ? (tt === 'trade' ? 'offiTrade' : 'offiRent')
        : (tt === 'trade' ? 'rhTrade'   : 'rhRent');
      const endpoint = ENDPOINTS[endpointKey];

      for (const ym of ymList) {
        if (signal?.aborted) throw new DOMException('중단됨', 'AbortError');
        try {
          const items = await fetchAllPages(endpoint, lawdCd, ym, signal);
          items.forEach(raw => {
            const item = normalizeItem(raw, bt, tt);
            if (!item.isCancelled) results.push(item);
          });
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          console.warn(`[API] ${endpointKey} ${lawdCd} ${ym} 오류:`, e.message);
        }
        done++;
        if (onProgress) onProgress(done, total);
      }
    }
  }
  return results;
}
