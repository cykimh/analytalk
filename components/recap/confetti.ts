// 연말결산(v4.1)의 폭죽: 색종이와 말풍선·ㅋ을 섞어 화면 양옆에서 쏘거나, 누른 자리에서 조금 터뜨린다. 캔버스 하나에 그리고 다 떨어지면 멈춘다
type Kind = "paper" | "laugh" | "bubble";
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  r: number;
  vr: number;
  size: number;
  color: string;
  kind: Kind;
  /** kind가 laugh일 때 그리는 글자 */
  word: string;
  life: number;
}
/** 색종이·말풍선 섞은 것(기본), 하트, ㅋ만 */
export type BurstTheme = "party" | "heart" | "laugh";

const COLORS = ["#5b8cff", "#22d3a6", "#ffd84d", "#ff7a59", "#a78bfa", "#ff5fa2", "#ffffff"];
const HEARTS = ["#ffffff", "#ffd84d", "#ff9ec4", "#7a0b2e"];
const WORDS = ["ㅋ", "ㅋㅋ", "ㅎ", "ㅠ", "!"];
const kindOf = (i: number): Kind => (i % 5 === 0 ? "bubble" : i % 3 === 0 ? "laugh" : "paper");
const spread = (n: number) => (Math.random() - 0.5) * n;

export function createConfetti(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  let bits: Bit[] = [];
  let raf = 0;
  let last = 0;

  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(b: Bit) {
    if (!ctx) return;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.kind === "paper" ? b.r : Math.sin(b.r) * 0.5);
    ctx.fillStyle = b.color;
    if (b.kind === "paper") {
      ctx.scale(1, Math.cos(b.r * 1.7));
      ctx.fillRect(-b.size / 2, -b.size * 0.7, b.size, b.size * 1.4);
    } else if (b.kind === "laugh") {
      ctx.font = `900 ${b.size * 2.2}px pretendard, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.word, 0, 0);
    } else {
      const [w, h] = [b.size * 3.2, b.size * 2.1];
      ctx.beginPath();
      // roundRect는 iOS 16부터. 없으면 네모로 그린다(던지면 폭죽 전체가 멈춘다)
      if ("roundRect" in ctx) ctx.roundRect(-w / 2, -h / 2, w, h, [h / 2, h / 2, h / 2, 2]);
      else (ctx as CanvasRenderingContext2D).rect(-w / 2, -h / 2, w, h);
      ctx.fill();
      ctx.fillStyle = "#0b1020";
      for (const dx of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.arc(dx * b.size * 0.75, 0, b.size * 0.22, 0, 7);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function loop(now: number) {
    // 화면 주사율(60·120Hz)과 상관없이 같은 빠르기로 떨어진다. 탭을 떠났다 오면 한 번에 건너뛰지 않는다
    const dt = Math.min((now - last) / 16.7, 3);
    last = now;
    ctx?.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter((b) => b.y < innerHeight + 40 && (b.life -= dt) > 0);
    for (const b of bits) {
      b.vy += b.g * dt;
      b.vx *= 0.985 ** dt;
      b.vy *= 0.975 ** dt;
      b.x += (b.vx + Math.sin(b.r * 2) * 0.7) * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      draw(b);
    }
    raf = bits.length > 0 ? requestAnimationFrame(loop) : 0;
  }

  function start() {
    if (raf || !ctx) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const bit = (i: number, x: number, y: number, vx: number, vy: number, k: number, theme: BurstTheme = "party"): Bit => ({
    x, y, vx, vy, g: 0.45 * k, r: Math.random() * 6, vr: spread(0.35), size: 7 + Math.random() * (theme === "party" ? 6 : 10),
    color: theme === "heart" ? HEARTS[i % HEARTS.length] : COLORS[i % COLORS.length],
    kind: theme === "party" ? kindOf(i) : "laugh",
    word: theme === "heart" ? "♥" : theme === "laugh" ? "ㅋ".repeat(1 + (i % 3)) : WORDS[i % WORDS.length],
    life: 420,
  });

  return {
    /** 양옆 아래에서 크게 */
    burst(theme: BurstTheme = "party") {
      fit();
      const k = Math.sqrt(innerHeight / 900);
      const each = innerWidth < 760 ? 55 : 85;
      for (const side of [-1, 1]) {
        for (let i = 0; i < each; i++) {
          const angle = -((side < 0 ? 52 : 98) + Math.random() * 30) * (Math.PI / 180);
          const speed = (20 + Math.random() * 16) * k;
          bits.push(bit(i, side < 0 ? -10 : innerWidth + 10, innerHeight * 0.95, Math.cos(angle) * speed, Math.sin(angle) * speed, k, theme));
        }
      }
      start();
    },
    /** 누른 자리에서 조금 */
    pop(x: number, y: number) {
      fit();
      for (let i = 0; i < 12; i++) bits.push(bit(Math.floor(Math.random() * 30), x, y, spread(12), -6 - Math.random() * 8, 1));
      start();
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      bits = [];
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

export type Confetti = ReturnType<typeof createConfetti>;

/** 메시지 점: 사람 비율대로 색을 섞은 점이 화면에 하나씩 켜진다. 멈추는 함수를 돌려준다. calm이면 한 번에 그린다 */
export function paintDots(canvas: HTMLCanvasElement, groups: { color: string; dots: number }[], calm: boolean): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  [canvas.width, canvas.height] = [w * dpr, h * dpr];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const scale = Math.min(0.9, 0.5 + w / 3200);
  const dots = groups.flatMap((g) =>
    Array.from({ length: g.dots }, () => ({ x: Math.random() * w, y: Math.random() * h, r: (1.6 + Math.random() * 2.8) * scale, color: g.color, at: Math.random() * 2000 })),
  );
  const t0 = performance.now() + 300;
  let raf = 0;
  function frame(now: number) {
    const t = calm ? Infinity : now - t0;
    ctx!.clearRect(0, 0, w, h);
    let done = true;
    for (const d of dots) {
      const a = Math.min(1, Math.max(0, (t - d.at) / 380));
      if (a < 1) done = false;
      if (a <= 0) continue;
      ctx!.globalAlpha = 0.5 * a;
      ctx!.fillStyle = d.color;
      ctx!.beginPath();
      ctx!.arc(d.x, d.y, d.r * (1 + 0.9 * Math.sin(a * Math.PI)), 0, 7);
      ctx!.fill();
    }
    if (!done) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, w, h);
  };
}
