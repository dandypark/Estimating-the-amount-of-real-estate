// SheetJS 기반 엑셀 내보내기

function exportToExcel(data, filename = '부동산_실거래가.xlsx') {
  if (!data || data.length === 0) {
    alert('다운로드할 데이터가 없습니다.');
    return;
  }

  const BTYPE = { offi: '오피스텔', rh: '연립다세대' };
  const TTYPE = { trade: '매매', rent: '전월세' };

  function fmtPrice(val) {
    if (val === null || val === undefined) return '';
    return parseInt(val);
  }

  const rows = data.map(d => {
    const py = d.area ? parseFloat((d.area / 3.305785).toFixed(2)) : '';
    const rentType = (d.tradeType === 'rent' && (!d.rent || d.rent === 0)) ? '전세' : TTYPE[d.tradeType];
    return {
      '건물유형':     BTYPE[d.buildingType] || d.buildingType,
      '거래유형':     rentType,
      '법정동':       d.dong,
      '건물명':       d.name || '',
      '지번':         d.jibun || '',
      '건축년도':     d.buildYear || '',
      '층':           d.floor || '',
      '전용면적(㎡)': d.area || '',
      '전용면적(평)': py,
      '매매금액(만원)':  d.tradeType === 'trade' ? fmtPrice(d.price) : '',
      '보증금(만원)':    d.deposit !== null ? fmtPrice(d.deposit) : '',
      '월세(만원)':      d.rent ? fmtPrice(d.rent) : '',
      '거래일':       d.date,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);

  // 컬럼 너비 자동 설정
  const colWidths = Object.keys(rows[0]).map(k => ({
    wch: Math.max(k.length * 2, 10)
  }));
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '실거래가');
  XLSX.writeFile(wb, filename);
}
