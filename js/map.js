// Leaflet 지도 + MarkerCluster

let _map = null;
let _clusterGroup = null;
let _groupDataStore = {};   // gid → items[]
let _groupSortState = {};   // gid → { col, dir }
let _groupIdCounter = 0;

const MARKER_COLORS = {
  offiTrade: '#1a73e8',
  offiRent:  '#4fc3f7',
  rhTrade:   '#e53935',
  rhRent:    '#ff7043',
  multi:     '#7b1fa2',
};

const LABEL_MAP = {
  offiTrade: '오피스텔 매매',
  offiRent:  '오피스텔 전월세',
  rhTrade:   '연립다세대 매매',
  rhRent:    '연립다세대 전월세',
};

const TRADE_LABEL = {
  trade:  '매매',
  jeonse: '전세',
  wolse:  '월세',
};

function initMap(containerId = 'map') {
  if (_map) { _map.remove(); _map = null; }

  _map = L.map(containerId, {
    center: [37.5665, 126.9780],
    zoom: 12,
    zoomControl: true,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(_map);

  _clusterGroup = L.markerClusterGroup({ chunkedLoading: true });
  _map.addLayer(_clusterGroup);
}

function clearMarkers() {
  if (_clusterGroup) _clusterGroup.clearLayers();
  _groupDataStore = {};
  _groupSortState = {};
  _groupIdCounter = 0;
}

function formatPrice(val) {
  if (val === null || val === undefined) return '-';
  const n = parseInt(val);
  if (n >= 10000) {
    const eok = Math.floor(n / 10000);
    const man = n % 10000;
    return man > 0 ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`;
  }
  return `${n.toLocaleString()}만`;
}

// 그룹핑 키: 건물명+동+지번 우선, 없으면 좌표(소수점 3자리 ≈ 111m) 사용
function groupKey(item) {
  if (item.name && item.dong) {
    return `addr:${item.name}||${item.dong}||${item.jibun || ''}`;
  }
  return `coord:${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
}

function typeKey(item) {
  return `${item.buildingType}${item.tradeType.charAt(0).toUpperCase() + item.tradeType.slice(1)}`;
}

function tradeLabel(item) {
  if (item.tradeType === 'trade') return '매매';
  return (!item.rent || item.rent === 0) ? '전세' : '월세';
}

// 단일 마커 아이콘
function makeIcon(color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32" viewBox="0 0 24 32">
    <path d="M12 0C5.373 0 0 5.373 0 12c0 9 12 20 12 20s12-11 12-20C24 5.373 18.627 0 12 0z" fill="${color}" stroke="white" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="5" fill="white"/>
  </svg>`;
  return L.divIcon({
    html: svg,
    iconSize: [24, 32],
    iconAnchor: [12, 32],
    popupAnchor: [0, -34],
    className: '',
  });
}

// 다건 마커 아이콘 (건수 뱃지)
function makeGroupIcon(count, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">
    <path d="M16 0C7.163 0 0 7.163 0 16c0 11 16 24 16 24s16-13 16-24C32 7.163 24.837 0 16 0z" fill="${color}" stroke="white" stroke-width="1.5"/>
    <circle cx="16" cy="15" r="9" fill="white"/>
    <text x="16" y="19" text-anchor="middle" font-size="${count > 9 ? 8 : 10}" font-weight="bold" fill="${color}" font-family="sans-serif">${count}</text>
  </svg>`;
  return L.divIcon({
    html: svg,
    iconSize: [32, 40],
    iconAnchor: [16, 40],
    popupAnchor: [0, -42],
    className: '',
  });
}

// 단일 아이템 팝업
function buildSinglePopup(item) {
  const key = typeKey(item);
  const label = LABEL_MAP[key] || '';
  const py = (item.area / 3.305785).toFixed(1);

  let priceHtml = '';
  if (item.tradeType === 'trade') {
    priceHtml = `<div class="popup-price">매매가: <strong>${formatPrice(item.price)}</strong></div>`;
  } else {
    const rt = tradeLabel(item);
    priceHtml = `<div class="popup-price">${rt} 보증금: <strong>${formatPrice(item.deposit)}</strong>`;
    if (item.rent && item.rent > 0) priceHtml += ` / 월: <strong>${formatPrice(item.rent)}</strong>`;
    priceHtml += `</div>`;
  }

  return `
    <div class="popup-card">
      <div class="popup-type ${key}">${label}</div>
      <div class="popup-name">${item.name || '(건물명 없음)'}</div>
      <div class="popup-addr">${item.dong} ${item.jibun}</div>
      <div class="popup-meta">건축: ${item.buildYear || '-'}년 | ${item.floor}층 | ${item.area}㎡ (${py}평)</div>
      ${priceHtml}
      <div class="popup-date">거래일: ${item.date}</div>
      <div class="popup-geo">📍 ${item._geoSource === 'kakao' ? '카카오(정밀)' : item._geoSource === 'nominatim' ? 'Nominatim' : '근사치'}</div>
    </div>
  `;
}

// 그룹 테이블 행 렌더링
function _renderGroupRow(item) {
  const key    = typeKey(item);
  const tl     = tradeLabel(item);
  const areaPy = (item.area / 3.305785).toFixed(1);
  let priceText = '';
  if (item.tradeType === 'trade') {
    priceText = formatPrice(item.price);
  } else {
    priceText = formatPrice(item.deposit);
    if (item.rent && item.rent > 0) priceText += `<br><small>월 ${formatPrice(item.rent)}</small>`;
  }
  return `<tr>
    <td><span class="pm-badge ${key}">${tl}</span></td>
    <td class="pm-num">${item.area}<br><small>${areaPy}평</small></td>
    <td class="pm-num">${item.floor || '-'}층</td>
    <td class="pm-num">${priceText}</td>
    <td class="pm-date">${item.date}</td>
  </tr>`;
}

// 정렬 값 추출
function _groupSortVal(item, col) {
  switch (col) {
    case 'type':  return tradeLabel(item);
    case 'area':  return item.area || 0;
    case 'floor': return parseFloat(item.floor) || 0;
    case 'price': return item.tradeType === 'trade' ? (item.price || 0) : (item.deposit || 0);
    case 'date':  return item.date;
  }
  return '';
}

// 헤더 클릭 정렬 (글로벌 — 팝업 onclick에서 호출)
function _sortGroupTable(gid, col) {
  const items = _groupDataStore[gid];
  if (!items) return;

  const state = _groupSortState[gid] || { col: 'date', dir: -1 };
  if (state.col === col) state.dir *= -1;
  else { state.col = col; state.dir = -1; }
  _groupSortState[gid] = state;

  const sorted = [...items].sort((a, b) => {
    const va = _groupSortVal(a, col), vb = _groupSortVal(b, col);
    if (typeof va === 'number') return (va - vb) * state.dir;
    return String(va).localeCompare(String(vb), 'ko') * state.dir;
  });

  const tbody = document.getElementById(`pm-tbody-${gid}`);
  if (tbody) tbody.innerHTML = sorted.map(_renderGroupRow).join('');

  // 헤더 정렬 표시 갱신
  document.querySelectorAll(`#pm-thead-${gid} th`).forEach(th => {
    th.classList.remove('pm-sort-asc', 'pm-sort-desc');
    if (th.dataset.col === col) th.classList.add(state.dir === 1 ? 'pm-sort-asc' : 'pm-sort-desc');
  });
}

// 다건 그룹 팝업 (테이블 + 정렬)
function buildGroupPopup(items) {
  const gid   = ++_groupIdCounter;
  _groupDataStore[gid] = items;
  _groupSortState[gid] = { col: 'date', dir: -1 };

  const first  = items[0];
  // 초기: 날짜 내림차순
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));

  const cols = [
    { key: 'type',  label: '유형' },
    { key: 'area',  label: '면적' },
    { key: 'floor', label: '층' },
    { key: 'price', label: '가격' },
    { key: 'date',  label: '거래일' },
  ];
  const headers = cols.map(c =>
    `<th data-col="${c.key}" class="pm-th${c.key === 'date' ? ' pm-sort-desc' : ''}"
        onclick="_sortGroupTable(${gid},'${c.key}')">${c.label}</th>`
  ).join('');

  return `
    <div class="popup-group">
      <div class="popup-name">${first.name || '(건물명 없음)'}</div>
      <div class="popup-addr">${first.dong} ${first.jibun}</div>
      <div class="pm-count">총 <strong>${items.length}건</strong>의 거래 내역</div>
      <div class="pm-scroll">
        <table class="pm-table">
          <thead id="pm-thead-${gid}"><tr>${headers}</tr></thead>
          <tbody id="pm-tbody-${gid}">${sorted.map(_renderGroupRow).join('')}</tbody>
        </table>
      </div>
    </div>
  `;
}

function addMarkersToMap(geoItems) {
  if (!_map || !_clusterGroup) return;
  clearMarkers();

  // 건물명+주소 기준 그룹핑
  const groups = new Map();
  for (const item of geoItems) {
    if (!item.lat || !item.lng) continue;
    const key = groupKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const markers = [];
  for (const [, items] of groups) {
    // 그룹 내 좌표 평균 → 마커 위치
    const lat = items.reduce((s, d) => s + d.lat, 0) / items.length;
    const lng = items.reduce((s, d) => s + d.lng, 0) / items.length;

    if (items.length === 1) {
      const item = items[0];
      const color = MARKER_COLORS[typeKey(item)] || '#555';
      const marker = L.marker([lat, lng], { icon: makeIcon(color) });
      marker.bindPopup(buildSinglePopup(item), { maxWidth: 270 });
      markers.push(marker);
    } else {
      // 가장 많은 거래유형의 색상 사용
      const typeCounts = {};
      items.forEach(d => { const k = typeKey(d); typeCounts[k] = (typeCounts[k] || 0) + 1; });
      const dominant = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0][0];
      const color = MARKER_COLORS[dominant] || MARKER_COLORS.multi;

      const marker = L.marker([lat, lng], { icon: makeGroupIcon(items.length, color) });
      marker.bindPopup(buildGroupPopup(items), { maxWidth: 400 });
      markers.push(marker);
    }
  }

  _clusterGroup.addLayers(markers);

  if (markers.length > 0) {
    _map.fitBounds(_clusterGroup.getBounds().pad(0.1));
  }
}

function centerMap(lat, lng, zoom = 13) {
  if (_map) _map.setView([lat, lng], zoom);
}
