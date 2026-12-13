/**
 * Timemark Camera + Định vị GPS (< 20m = Đã đến 2KEDU) + Watermark Engine cho ILove2KEDU v2.0
 */
window.TimemarkEngine = (function () {
  let mediaStream = null;
  let facingMode = 'user';

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function applyCenterProximity(gpsObj, centerCoords) {
    if (!gpsObj) return null;
    const out = Object.assign({}, gpsObj);
    if (centerCoords && typeof centerCoords.lat === 'number' && typeof centerCoords.lng === 'number') {
      const dist = haversineMeters(out.lat, out.lng, centerCoords.lat, centerCoords.lng);
      const radius = Number(centerCoords.radiusMeters) || 20;
      out.distanceMeters = dist;
      out.isAt2KEdu = dist < radius || dist <= 20;
      if (out.isAt2KEdu) {
        out.locationText = 'Đã đến 2KEDU';
      } else {
        const baseAddr = out.rawAddress || `Tọa độ ${out.lat}, ${out.lng}`;
        out.locationText = baseAddr;
      }
    }
    return out;
  }

  function getPositionWithFallback() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Trình duyệt không hỗ trợ GPS.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        resolve,
        (err) => {
          if (err.code === 1) {
            reject(err);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            resolve,
            reject,
            { enableHighAccuracy: false, timeout: 9000, maximumAge: 60000 }
          );
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 10000 }
      );
    });
  }

  async function fetchGPS(centerCoords) {
    try {
      const pos = await getPositionWithFallback();
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy = Math.round(pos.coords.accuracy || 0);
      const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

      // Kiểm tra khoảng cách với 2KEDU trước — nếu dưới 20m thì hiển thị ngay "Đã đến 2KEDU" cực nhanh!
      let distanceMeters = null;
      let isAt2KEdu = false;
      if (centerCoords && typeof centerCoords.lat === 'number' && typeof centerCoords.lng === 'number') {
        distanceMeters = haversineMeters(lat, lng, centerCoords.lat, centerCoords.lng);
        isAt2KEdu = distanceMeters <= 20;
      }

      let address = '';
      if (!isAt2KEdu) {
        try {
          const ctrl = new AbortController();
          setTimeout(() => ctrl.abort(), 3500);
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=vi`,
            { signal: ctrl.signal }
          );
          if (r.ok) {
            const d = await r.json();
            if (d && d.display_name) {
              address = d.display_name.split(',').slice(0, 4).join(', ');
            }
          }
        } catch (_) {}
      }

      const rawAddress = address || `Tọa độ ${lat}, ${lng}`;
      return applyCenterProximity({
        lat,
        lng,
        accuracy,
        mapsUrl,
        rawAddress,
        distanceMeters,
        isAt2KEdu,
        locationText: isAt2KEdu ? 'Đã đến 2KEDU' : rawAddress
      }, centerCoords);
    } catch (err) {
      let msg = 'Không lấy được vị trí GPS.';
      if (err && err.code === 1) msg = 'Vui lòng cấp quyền vị trí (GPS) cho trình duyệt.';
      else if (err && err.code === 2) msg = 'Chưa bật định vị GPS trên điện thoại.';
      else if (err && err.code === 3) msg = 'Quá thời gian dò GPS, hãy bấm "Định vị lại".';
      else if (err && err.message) msg = err.message;
      throw new Error(msg);
    }
  }

  async function startCamera(videoEl, mode) {
    stopCamera(videoEl);
    if (mode) facingMode = mode;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Không mở được camera trực tiếp. Hãy bấm biểu tượng 🖼️ để chụp bằng camera điện thoại!');
    }
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode }, width: { ideal: 900 }, height: { ideal: 1200 } },
      audio: false
    });
    videoEl.srcObject = mediaStream;
    videoEl.classList.toggle('mirrored', facingMode === 'user');
    await videoEl.play();
    return facingMode;
  }

  function stopCamera(videoEl) {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (videoEl) videoEl.srcObject = null;
  }

  function isCameraRunning() {
    return Boolean(mediaStream);
  }

  async function flipCamera(videoEl) {
    facingMode = facingMode === 'user' ? 'environment' : 'user';
    return startCamera(videoEl, facingMode);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  /**
   * Vẽ dấu Timemark hiện đại ở mép dưới ảnh
   */
  function drawTimemarkStamp(ctx, w, h, info) {
    const pad = Math.round(w * 0.025);
    const scale = w / 720;
    const boxW = w - pad * 2;
    const boxH = Math.round(90 * scale);
    const boxX = pad;
    const boxY = h - boxH - pad;

    ctx.save();
    roundRect(ctx, boxX, boxY, boxW, boxH, Math.round(12 * scale));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    ctx.fill();

    // Viền nhấn trái: màu xanh ngọc nếu "Đã đến 2KEDU", màu hồng thương hiệu nếu ngoài 20m
    ctx.fillStyle = info.isAt2KEdu ? '#10b981' : '#f43f5e';
    ctx.fillRect(boxX, boxY + Math.round(9 * scale), Math.max(3, Math.round(4.5 * scale)), boxH - Math.round(18 * scale));

    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 3;

    const leftX = boxX + Math.round(15 * scale);

    // Dòng 1: Giờ + Ngày + Thương hiệu ILove2KEDU
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(22 * scale)}px "Be Vietnam Pro", Arial, sans-serif`;
    ctx.fillText(`${info.timeText}  •  ${info.dateText}`, leftX, boxY + Math.round(28 * scale));

    ctx.fillStyle = '#fda4af';
    ctx.font = `700 ${Math.round(13 * scale)}px "Be Vietnam Pro", Arial, sans-serif`;
    const brandText = '♥ ILove2KEDU';
    const bw = ctx.measureText(brandText).width;
    ctx.fillText(brandText, boxX + boxW - bw - Math.round(12 * scale), boxY + Math.round(26 * scale));

    // Dòng 2: Thông tin nhân sự
    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.round(14 * scale)}px "Be Vietnam Pro", Arial, sans-serif`;
    const maxUser = 66;
    const uStr = info.userLine.length > maxUser ? info.userLine.slice(0, maxUser - 1) + '…' : info.userLine;
    ctx.fillText(uStr, leftX, boxY + Math.round(52 * scale));

    // Dòng 3: Vị trí GPS ("Đã đến 2KEDU" màu xanh sáng nổi bật)
    ctx.fillStyle = info.isAt2KEdu ? '#6ee7b7' : '#bae6fd';
    ctx.font = `${info.isAt2KEdu ? '700' : '500'} ${Math.round(13.5 * scale)}px "Be Vietnam Pro", Arial, sans-serif`;
    const maxLoc = 70;
    const locStr = info.gpsLine.length > maxLoc ? info.gpsLine.slice(0, maxLoc - 1) + '…' : info.gpsLine;
    ctx.fillText(locStr, leftX, boxY + Math.round(74 * scale));

    ctx.restore();
  }

  function captureFromVideo(videoEl, canvasEl, info) {
    const vw = videoEl.videoWidth || 720;
    const vh = videoEl.videoHeight || 960;
    const maxW = 720;
    const ratio = vw > maxW ? maxW / vw : 1;
    const w = Math.round(vw * ratio);
    const h = Math.round(vh * ratio);

    canvasEl.width = w;
    canvasEl.height = h;
    const ctx = canvasEl.getContext('2d');
    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, 0, 0, w, h);
    ctx.restore();

    drawTimemarkStamp(ctx, w, h, info);
    return canvasEl.toDataURL('image/jpeg', 0.8);
  }

  function captureFromFile(file, canvasEl, info) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 720;
          const ratio = img.width > maxW ? maxW / img.width : 1;
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          canvasEl.width = w;
          canvasEl.height = h;
          const ctx = canvasEl.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          drawTimemarkStamp(ctx, w, h, info);
          resolve(canvasEl.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => reject(new Error('Không đọc được ảnh.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Lỗi tải ảnh.'));
      reader.readAsDataURL(file);
    });
  }

  return {
    haversineMeters,
    applyCenterProximity,
    fetchGPS,
    startCamera,
    stopCamera,
    isCameraRunning,
    flipCamera,
    captureFromVideo,
    captureFromFile
  };
})();
