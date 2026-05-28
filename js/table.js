// 데이터 테이블 렌더링 / 정렬 / 페이지네이션

const TABLE_PAGE_SIZE = 100;
let _tableData = [];
let _filteredData = [];
let _sortCol = 'date';
let _sortDir = -1; // -1: 내림차순
let _currentPage = 1;
let _selectedUids = new Set();

const BTYPE = { offi: '오피스텔', rh: '연립다세대' };
const TTYPE = { trade: '매매', rent: '전월세' };

function formatPrice(val) {
  if (val === null || val === undefined) return '';
  const n = parseInt(val);
  if (n >= 10000) {
    const eok = Math.floor(n / 10000);
    const man = n % 10000;
    return man > 0 ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`;
  }
  return `${n.toLocaleString()}만`;
}

function setTableData(data) {
  _tableData = data;
  _filteredData = [...data];
  _selectedUids.clear();
  _currentPage = 1;
  sortData();          // 현재 정렬 기준 유지
  _updateSelectBtn();
  renderTable();
  renderPagination();
}

function filterTable(dongFilter) {
  _filteredData = dongFilter
    ? _tableData.filter(d => d.dong === dongFilter)
    : [..._tableData];
  _currentPage = 1;
  sortData();
  renderTable();
  renderPagination();
}

function sortData() {
  _filteredData.sort((a, b) => {
    let va = a[_sortCol], vb = b[_sortCol];
    if (va === null || va === undefined) va = '';
    if (vb === null || vb === undefined) vb = '';
    if (typeof va === 'number') return (va - vb) * _sortDir;
    return String(va).localeCompare(String(vb), 'ko') * _sortDir;
  });
}

function renderTable() {
  const tbody = document.getElementById('table-body');
  const countEl = document.getElementById('result-count');
  if (!tbody) return;

  countEl.textContent = `검색 결과: ${_filteredData.length.toLocaleString()}건`;

  if (_filteredData.length === 0) {
    tbody.innerHTML = '<tr><td colspan="13" class="table-empty">조회된 데이터가 없습니다.</td></tr>';
    return;
  }

  const start = (_currentPage - 1) * TABLE_PAGE_SIZE;
  const pageData = _filteredData.slice(start, start + TABLE_PAGE_SIZE);

  // 전체선택 체크박스 상태 업데이트
  const allChecked = pageData.length > 0 && pageData.every(d => _selectedUids.has(d._uid));
  const selectAllCb = document.getElementById('select-all-cb');
  if (selectAllCb) selectAllCb.checked = allChecked;

  tbody.innerHTML = pageData.map(d => {
    const py = d.area ? (d.area / 3.305785).toFixed(1) : '-';
    const rentLabel = (d.tradeType === 'rent' && (!d.rent || d.rent === 0)) ? '전세' : TTYPE[d.tradeType];
    const checked = _selectedUids.has(d._uid) ? 'checked' : '';
    const rowClass = _selectedUids.has(d._uid) ? 'selected' : '';
    return `<tr class="${rowClass}" data-uid="${d._uid}">
      <td><input type="checkbox" class="row-cb" data-uid="${d._uid}" ${checked} /></td>
      <td><span class="badge ${d.buildingType}">${BTYPE[d.buildingType]}</span></td>
      <td><span class="badge ${d.tradeType}">${rentLabel}</span></td>
      <td>${d.dong}</td>
      <td>${d.name || '-'}</td>
      <td>${d.jibun || '-'}</td>
      <td>${d.buildYear || '-'}</td>
      <td>${d.floor || '-'}</td>
      <td title="${d.area}㎡">${d.area}<br><small>(${py}평)</small></td>
      <td>${d.tradeType === 'trade' ? formatPrice(d.price) : '-'}</td>
      <td>${d.deposit !== null ? formatPrice(d.deposit) : '-'}</td>
      <td>${d.rent ? formatPrice(d.rent) : '-'}</td>
      <td>${d.date}</td>
    </tr>`;
  }).join('');
}

function renderPagination() {
  const container = document.getElementById('pagination');
  if (!container) return;

  const totalPages = Math.ceil(_filteredData.length / TABLE_PAGE_SIZE);
  if (totalPages <= 1) { container.innerHTML = ''; return; }

  const maxBtns = 7;
  let start = Math.max(1, _currentPage - Math.floor(maxBtns / 2));
  let end = Math.min(totalPages, start + maxBtns - 1);
  if (end - start < maxBtns - 1) start = Math.max(1, end - maxBtns + 1);

  let html = `<button class="page-btn" ${_currentPage === 1 ? 'disabled' : ''} data-page="${_currentPage - 1}">‹</button>`;
  for (let p = start; p <= end; p++) {
    html += `<button class="page-btn ${p === _currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
  }
  html += `<button class="page-btn" ${_currentPage === totalPages ? 'disabled' : ''} data-page="${_currentPage + 1}">›</button>`;
  container.innerHTML = html;
}

function _updateSelectBtn() {
  const btn = document.getElementById('show-selected-btn');
  if (btn) btn.disabled = _selectedUids.size === 0;
}

function initTableEvents() {
  // 정렬 (헤더 클릭)
  document.querySelectorAll('#data-table th[data-col]').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (_sortCol === col) _sortDir *= -1;
      else { _sortCol = col; _sortDir = -1; }
      _updateSortHeaders();
      sortData();
      renderTable();
    });
  });

  // 페이지네이션
  document.getElementById('pagination')?.addEventListener('click', e => {
    const btn = e.target.closest('.page-btn');
    if (!btn || btn.disabled) return;
    _currentPage = parseInt(btn.dataset.page);
    renderTable();
    renderPagination();
    document.getElementById('data-table')?.scrollIntoView({ behavior: 'smooth' });
  });

  // 전체선택 체크박스
  document.getElementById('select-all-cb')?.addEventListener('change', e => {
    const start = (_currentPage - 1) * TABLE_PAGE_SIZE;
    const pageData = _filteredData.slice(start, start + TABLE_PAGE_SIZE);
    if (e.target.checked) {
      pageData.forEach(d => _selectedUids.add(d._uid));
    } else {
      pageData.forEach(d => _selectedUids.delete(d._uid));
    }
    _updateSelectBtn();
    renderTable();
  });

  // 개별 체크박스 (이벤트 위임)
  document.getElementById('table-body')?.addEventListener('change', e => {
    const cb = e.target.closest('.row-cb');
    if (!cb) return;
    const uid = parseInt(cb.dataset.uid);
    if (cb.checked) _selectedUids.add(uid);
    else _selectedUids.delete(uid);
    _updateSelectBtn();
    const row = cb.closest('tr');
    if (row) row.classList.toggle('selected', cb.checked);
    // 전체선택 체크박스 상태 동기화
    const start = (_currentPage - 1) * TABLE_PAGE_SIZE;
    const pageData = _filteredData.slice(start, start + TABLE_PAGE_SIZE);
    const allChecked = pageData.length > 0 && pageData.every(d => _selectedUids.has(d._uid));
    const selectAllCb = document.getElementById('select-all-cb');
    if (selectAllCb) selectAllCb.checked = allChecked;
  });
}

function getFilteredData() { return _filteredData; }
function getAllData() { return _tableData; }
function getSelectedItems() {
  return _filteredData.filter(d => _selectedUids.has(d._uid));
}

// 외부에서 정렬 설정 (datafilter.js → 드롭다운)
function setSortOrder(col, dir) {
  _sortCol = col;
  _sortDir = dir;
  _updateSortHeaders();
  sortData();
  renderTable();
  renderPagination();
}

function _updateSortHeaders() {
  document.querySelectorAll('#data-table th').forEach(t => t.classList.remove('sort-asc', 'sort-desc'));
  const th = document.querySelector(`#data-table th[data-col="${_sortCol}"]`);
  if (th) th.classList.add(_sortDir === 1 ? 'sort-asc' : 'sort-desc');
}
