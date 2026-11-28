// jsdom has no canvas 2D context; stub just enough for the procedural texture
// generators and canvas creation paths used at store init time.
class FakeCtx {
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = '';
  font = '';
  textAlign = '';
  imageSmoothingEnabled = true;
  imageSmoothingQuality = '';
  fillRect() {}
  strokeRect() {}
  clearRect() {}
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  quadraticCurveTo() {}
  bezierCurveTo() {}
  fill() {}
  stroke() {}
  clip() {}
  save() {}
  restore() {}
  drawImage() {}
  createLinearGradient() {
    return { addColorStop() {} };
  }
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  }
  putImageData() {}
  getImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  }
  setTransform() {}
  fillText() {}
  measureText() {
    return { width: 0 };
  }
}

if (typeof HTMLCanvasElement !== 'undefined') {
  (HTMLCanvasElement.prototype as unknown as { getContext: () => CanvasRenderingContext2D }).getContext =
    function () {
      return new FakeCtx() as unknown as CanvasRenderingContext2D;
    };
  (HTMLCanvasElement.prototype as unknown as { toDataURL: () => string }).toDataURL = function () {
    return 'data:image/png;base64,stub';
  };
}

export {};
