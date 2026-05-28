// 결과 내 데이터 필터 (검색 결과 displayData 를 실시간으로 재필터링)

let _dfOpen = false;
let _dfBaseData      = [];
let _dfAllBuildings  = [];
let _dfBuildingCounts = {};
let _dfSearchTerm    = '';
let _dfSelectedBuildings = new Set();
let _dfBuildingMode  = 'include';
let _dfAreaUnit      = 'm2';

// ─── 초기화 ────────────────────────────────────────────────
function initDataFilter() {
  document.getElementById('data-filter-toggle').addEventListener('click', toggleDataFilter);

  document.getElementById('filter-reset-btn').addEventListener('click', e => {
    e.stopPropagation();
    resetDataFilter();
  });

  // 거래유형 체크박스
  ['df-type-trade', 'df-type-jeonse', 'df-type-wolse'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', applyDataFilters);
  });

  // 일반 입력값 → 즉시 재필터
  ['df-dong', 'df-date-from', 'df-date-to',
   'df-year-from', 'df-year-to',
   'df-area-from', 'df-area-to',
   'df-deposit-from', 'df-deposit-to',
   'df-rent-from', 'df-rent-to'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input',  applyDataFilters);
    el.addEventListener('change', applyDataFilters);
  });

  // 면적 단위 토글
  document.querySelectorAll('.df-unit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.df-unit-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _dfAreaUnit = btn.dataset.unit;
      applyDataFilters();
    });
  });

  // 건물명 검색
  document.getElementById('df-building-search').addEventListener('input', e => {
    _dfSearchTerm = e.target.value.trim();
    renderBuildingList();
  });

  // 건물 포함/제외 모드
  document.querySelectorAll('input[name="df-bmode"]').forEach(r => {
    r.addEventListener('change', () => {
      _dfBuildingMode = r.value;
      if (_dfSelectedBuildings.size > 0) applyDataFilters();
    });
  });

  // 건물 체크박스·태그 제거 — 이벤트 위임
  document.getElementById('df-building-list').addEventListener('change', e => {
    const cb = e.target.closest('.df-bld-cb');
    if (!cb) return;
    const name = cb.dataset.name;
    if (cb.checked) _dfSelectedBuildings.add(name);
    else _dfSelectedBuildings.delete(name);
    renderBuildingList();
    applyDataFilters();
  });

  document.getElementById('df-selected-buildings').addEventListener('click', e => {
    const btn = e.target.closest('.df-tag-remove');
    if (!btn) return;
    _dfSelectedBuildings.delete(btn.dataset.name);
    renderBuildingList();
    applyDataFilters();
  });
}

function toggleDataFilter() {
  _dfOpen = !_dfOpen;
  document.getElementById('data-filter-body').style.display = _dfOpen ? '' : 'none';
  document.querySelector('.df-toggle-icon').textContent = _dfOpen ? '▼' : '▶';
}

// ─── 패널 표시·업데이트 (새 검색 후 호출) ────────────────────
function showDataFilterPanel(data) {
  _dfBaseData = data;
  document.getElementById('data-filter-panel').style.display = '';

  // 읍면동 목록
  const dongs = [...new Set(data.map(d => d.dong).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  const dongEl = document.getElementById('df-dong');
  dongEl.innerHTML = '<option value="">전체</option>';
  dongs.forEach(d => dongEl.appendChild(new Option(d, d)));

  // 건물 목록 & 거래건수
  _dfBuildingCounts = {};
  data.forEach(d => {
    if (d.name) _dfBuildingCounts[d.name] = (_dfBuildingCounts[d.name] || 0) + 1;
  });
  _dfAllBuildings = [...new Set(data.map(d => d.name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  _dfSearchTerm = '';
  document.getElementById('df-building-search').value = '';
  renderBuildingList();
}

// ─── 필터 초기화 ────────────────────────────────────────────
function resetDataFilter() {
  _dfSelectedBuildings.clear();
  _dfSearchTerm   = '';
  _dfAreaUnit     = 'm2';
  _dfBuildingMode = 'include';

  ['df-dong', 'df-date-from', 'df-date-to', 'df-year-from', 'df-year-to',
   'df-area-from', 'df-area-to', 'df-deposit-from', 'df-deposit-to',
   'df-rent-from', 'df-rent-to', 'df-building-search'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  // 거래유형 전체 체크
  ['df-type-trade', 'df-type-jeonse', 'df-type-wolse'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.checked = true;
  });

  document.querySelectorAll('.df-unit-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.unit === 'm2')
  );
  const includeRadio = document.querySelector('input[name="df-bmode"][value="include"]');
  if (includeRadio) includeRadio.checked = true;

  renderBuildingList();
  _updateActiveBadge(false);
  applyDataFilters();
}

// ─── 건물 체크리스트 렌더링 ─────────────────────────────────
function renderBuildingList() {
  const listEl     = document.getElementById('df-building-list');
  const selectedEl = document.getElementById('df-selected-buildings');
  if (!listEl) return;

  const matched = _dfSearchTerm
    ? _dfAllBuildings.filter(b => b.includes(_dfSearchTerm))
    : _dfAllBuildings;

  const shown   = matched.slice(0, 60);
  const hasMore = matched.length > 60;

  listEl.innerHTML = shown.map(name => {
    const checked = _dfSelectedBuildings.has(name) ? 'checked' : '';
    const safe    = name.replace(/"/g, '&quot;');
    const count   = _dfBuildingCounts[name] || 0;
    const label   = count > 1 ? `${name} <span class="df-bld-count">(${count})</span>` : name;
    return `<label class="df-building-item">
      <input type="checkbox" class="df-bld-cb" data-name="${safe}" ${checked} />
      <span>${label}</span>
    </label>`;
  }).join('') +
  (hasMore ? `<div class="df-more-hint">…${matched.length - 60}개 더 있음 (검색어로 좁혀보세요)</div>` : '');

  if (_dfSelectedBuildings.size > 0) {
    selectedEl.style.display = '';
    selectedEl.innerHTML = '<span class="df-selected-label">선택:</span>' +
      [..._dfSelectedBuildings].map(name =>
        `<span class="df-tag">${name}<button class="df-tag-remove" data-name="${name.replace(/"/g,'&quot;')}">✕</button></span>`
      ).join('');
  } else {
    selectedEl.style.display = 'none';
    selectedEl.innerHTML = '';
  }
}

// ─── 필터 적용 (핵심 함수) ─────────────────────────────────
function applyDataFilters() {
  if (!_dfBaseData || !_dfBaseData.length) return;

  // 거래유형
  const showTrade  = document.getElementById('df-type-trade')?.checked  ?? true;
  const showJeonse = document.getElementById('df-type-jeonse')?.checked ?? true;
  const showWolse  = document.getElementById('df-type-wolse')?.checked  ?? true;

  // 값 읽기
  const dong          = document.getElementById('df-dong').value;
  const dealYearFrom  = parseInt(document.getElementById('df-date-from').value) || null;
  const dealYearTo    = parseInt(document.getElementById('df-date-to').value)   || null;
  const dateFrom      = dealYearFrom ? `${dealYearFrom}-01-01` : '';
  const dateTo        = dealYearTo   ? `${dealYearTo}-12-31`   : '';
  const buildYearFrom = parseInt(document.getElementById('df-year-from').value) || null;
  const buildYearTo   = parseInt(document.getElementById('df-year-to').value)   || null;
  const areaFromRaw   = parseFloat(document.getElementById('df-area-from').value) || null;
  const areaToRaw     = parseFloat(document.getElementById('df-area-to').value)   || null;
  const depositFrom   = parseFloat(document.getElementById('df-deposit-from').value);
  const depositTo     = parseFloat(document.getElementById('df-deposit-to').value);
  const rentFrom      = parseFloat(document.getElementById('df-rent-from').value);
  const rentTo        = parseFloat(document.getElementById('df-rent-to').value);

  // 면적 → ㎡ 변환
  const toM2 = v => (_dfAreaUnit === 'py' && v) ? v * 3.305785 : v;
  const areaFrom = toM2(areaFromRaw);
  const areaTo   = toM2(areaToRaw);

  let data = _dfBaseData;

  // 거래유형 필터 (전부 체크 시 생략)
  if (!showTrade || !showJeonse || !showWolse) {
    data = data.filter(d => {
      if (d.tradeType === 'trade') return showTrade;
      // rent: 전세 = rent가 0이거나 null, 월세 = rent > 0
      const isJeonse = !d.rent || d.rent === 0;
      return isJeonse ? showJeonse : showWolse;
    });
  }

  if (dong)          data = data.filter(d => d.dong === dong);
  if (dateFrom)      data = data.filter(d => d.date >= dateFrom);
  if (dateTo)        data = data.filter(d => d.date <= dateTo);
  if (buildYearFrom) data = data.filter(d => !d.buildYear || d.buildYear >= buildYearFrom);
  if (buildYearTo)   data = data.filter(d => !d.buildYear || d.buildYear <= buildYearTo);
  if (areaFrom !== null) data = data.filter(d => d.area >= areaFrom);
  if (areaTo   !== null) data = data.filter(d => d.area <= areaTo);
  if (!isNaN(depositFrom) && depositFrom >= 0)
    data = data.filter(d => d.deposit !== null && d.deposit >= depositFrom);
  if (!isNaN(depositTo) && depositTo >= 0)
    data = data.filter(d => d.deposit !== null && d.deposit <= depositTo);
  if (!isNaN(rentFrom) && rentFrom >= 0)
    data = data.filter(d => (d.rent || 0) >= rentFrom);
  if (!isNaN(rentTo) && rentTo >= 0)
    data = data.filter(d => (d.rent || 0) <= rentTo);

  // 건물명 필터 적용 전 데이터로 건물 목록 갱신
  _dfBuildingCounts = {};
  data.forEach(d => {
    if (d.name) _dfBuildingCounts[d.name] = (_dfBuildingCounts[d.name] || 0) + 1;
  });
  _dfAllBuildings = [...new Set(data.map(d => d.name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  // 현재 필터 결과에 없는 선택 건물 제거
  _dfSelectedBuildings = new Set([..._dfSelectedBuildings].filter(n => _dfBuildingCounts[n]));
  renderBuildingList();

  if (_dfSelectedBuildings.size > 0) {
    if (_dfBuildingMode === 'include')
      data = data.filter(d => _dfSelectedBuildings.has(d.name));
    else
      data = data.filter(d => !_dfSelectedBuildings.has(d.name));
  }

  setTableData(data);
  document.getElementById('export-btn').disabled = data.length === 0;
  renderSummary(calcSummary(data));

  const hasAny = !showTrade || !showJeonse || !showWolse ||
    dong || dealYearFrom || dealYearTo || buildYearFrom || buildYearTo ||
    areaFromRaw || areaToRaw ||
    (!isNaN(depositFrom) && depositFrom >= 0) || (!isNaN(depositTo) && depositTo >= 0) ||
    (!isNaN(rentFrom) && rentFrom >= 0) || (!isNaN(rentTo) && rentTo >= 0) ||
    _dfSelectedBuildings.size > 0;
  _updateActiveBadge(hasAny);
}

function _updateActiveBadge(active) {
  const badge = document.getElementById('df-active-badge');
  if (badge) badge.style.display = active ? '' : 'none';
}
