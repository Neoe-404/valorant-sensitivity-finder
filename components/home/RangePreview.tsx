"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Volume2, VolumeX, X } from "lucide-react";
import { cmPer360, eDpi } from "@/lib/mouse-math";

const targets = [
  { x: 17, y: 54, size: 44 },
  { x: 56, y: 37, size: 78 },
  { x: 84, y: 57, size: 52 },
];

function clickSound(context: AudioContext) {
  const time = context.currentTime;
  for (const hz of [2300, 185]) {
    const wave = context.createOscillator();
    const level = context.createGain();
    wave.frequency.setValueAtTime(hz, time);
    wave.frequency.exponentialRampToValueAtTime(hz * 0.54, time + 0.045);
    level.gain.setValueAtTime(0.075, time);
    level.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    wave.connect(level).connect(context.destination);
    wave.start(time);
    wave.stop(time + 0.046);
  }
}

export function RangePreview({ dpi }: { dpi: number }) {
  const [sens, setSens] = useState(0.32);
  const [hits, setHits] = useState(0);
  const [positions, setPositions] = useState(targets);
  const [motion, setMotion] = useState(false);
  const [sound, setSound] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const trail = useRef<SVGPolylineElement>(null);
  const frame = useRef(0);
  const points = useRef<{ x: number; y: number; time: number }[]>([]);

  function reset() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    points.current = [];
    trail.current?.setAttribute("points", "");
    for (const key of ["--x", "--y", "--aim-x", "--aim-y"])
      stage.current?.style.removeProperty(key);
  }

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reset();
      setMotion(!media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      cancelAnimationFrame(frame.current);
      void audio.current?.close();
    };
  }, []);

  function drawTrail(now: number) {
    points.current = points.current.filter((p) => now - p.time < 165);
    const line = trail.current;
    if (!line) return;
    line.setAttribute("points", points.current.map((p) => p.x + "," + p.y).join(" "));
    const last = points.current.at(-1);
    line.style.opacity = last ? String(1 - (now - last.time) / 165) : "0";
    frame.current = last ? requestAnimationFrame(drawTrail) : 0;
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (
      event.pointerType === "touch" ||
      (event.target as Element).closest(".range-hud,.range-controls")
    )
      return reset();
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const style = event.currentTarget.style;
    style.setProperty("--aim-x", x + "px");
    style.setProperty("--aim-y", y + "px");
    if (!motion) return;
    // Only the scenery moves. The preview never captures or scales the actual pointer.
    const shift = (fraction: number) => 4 * Math.tanh(((0.5 - fraction) * 6 * sens) / 0.32) + "px";
    style.setProperty("--x", shift(x / box.width));
    style.setProperty("--y", shift(y / box.height));
    points.current.push({ x, y, time: performance.now() });
    if (!frame.current) frame.current = requestAnimationFrame(drawTrail);
  }

  async function toggleSound() {
    if (sound) return setSound(false);
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setSound(true);
    } catch {
      setAudioError(true);
    }
  }

  function hit(index: number, button: HTMLButtonElement) {
    if (sound && audio.current) clickSound(audio.current);
    setHits((n) => n + 1);
    if (motion) {
      const marker = button.querySelector("svg")!.cloneNode(true) as SVGSVGElement;

      marker.classList.add("range-hit");
      marker.style.left = button.style.left;
      marker.style.top = button.style.top;
      stage.current?.append(marker);
      marker.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 450).onfinish =
        () => marker.remove();
    }
    const next = {
      ...positions[index],
      x: 12 + index * 32 + Math.random() * 10,
      y: (positions[index].y < 46 ? 56 : 29) + Math.random() * 7,
    };
    setPositions((previous) => previous.map((item, i) => (i === index ? next : item)));
  }

  return (
    <div
      ref={stage}
      className={"range-stage" + (motion ? " moving" : "")}
      onPointerMove={move}
      onPointerLeave={reset}
      aria-label="互动试射，不计入测试"
    >
      <div className="scenery">
        <div />
      </div>
      <div className="range-hud hud-cut">
        <button
          aria-pressed={motion}
          onClick={() => {
            reset();
            setMotion(!motion);
          }}
        >
          {motion ? "关闭动效" : "开启动效"}
        </button>
        <button
          aria-label="命中音效"
          aria-pressed={sound}
          onClick={toggleSound}
          disabled={audioError}
        >
          {audioError ? "音效不可用" : sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        点击靶心试射 /{" "}
        <b key={hits} aria-live="polite">
          {String(hits).padStart(2, "0")}
        </b>{" "}
        命中
      </div>
      {positions.map(({ x, y, size }, i) => (
        <button
          key={i}
          className="practice-target"
          aria-label={["左靶", "中靶", "右靶"][i]}
          style={{ left: x + "%", top: y + "%", width: size }}
          onClick={(e) => hit(i, e.currentTarget)}
        >
          <svg aria-hidden="true" viewBox="0 0 120 120" fill="none" stroke="white">
            <path strokeWidth="3" d="M39 39L55 55M81 39L65 55M39 81L55 65M81 81L65 65" />
            <circle cx="60" cy="60" r="30" stroke="#ff5264" />
            <circle cx="60" cy="60" r="20" />
            {Array.from({ length: 6 }, (_, j) => (
              <g key={j} transform={"rotate(" + j * 60 + " 60 60)"}>
                <path d="M60 25V15" strokeWidth="2" stroke={j % 2 ? "#ff5361" : "white"} />
              </g>
            ))}
            <text x="82" y="36" fill="white" stroke="none" fontSize="13">
              HIT
            </text>
          </svg>
        </button>
      ))}
      <svg className="range-trail" aria-hidden="true">
        <polyline ref={trail} fill="none" stroke="#7effe6" strokeWidth="2" />
      </svg>
      <svg
        className="range-sight"
        aria-hidden="true"
        width="44"
        height="44"
        stroke="#7effe6"
        strokeWidth="2.5"
      >
        <path d="M22 4V16M22 28V40M4 22H16M28 22H40M21 22H23" />
      </svg>
      <label className="range-controls hud-cut">
        灵敏度
        <input
          type="range"
          min="0.1"
          max="0.6"
          step="0.005"
          value={sens}
          onChange={(e) => setSens(Number(e.target.value))}
          aria-label="试射灵敏度"
        />
        <output>{sens.toFixed(3)}</output>
        <span>
          {dpi} DPI · {Math.round(eDpi(dpi, sens))} eDPI <br />
          <b>{cmPer360(dpi, sens).toFixed(1)} cm/360°</b>
        </span>
        <i className="anchors" />
      </label>
    </div>
  );
}

const drills = [
  [
    "FLICK",
    "甩枪",
    "快速锁定静止目标",
    "快速移动准星，点击随机出现的静止目标。观察首次落点是否越过目标或停得太早。",
  ],
  [
    "TRACK",
    "跟枪",
    "持续追踪移动目标",
    "连续跟随移动目标，尽量让准星保持在靶心。观察变向后的跟随误差。",
  ],
  ["MICRO", "微调", "精细修正准星落点", "在短距离内修正准星位置，观察细小移动的准确性与稳定性。"],
];

export function DrillCards() {
  const [selected, setSelected] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="section-title text-xl font-bold">测试项目</h2>
        <span className="text-xs text-dim">点击项目了解测试方式</span>
      </div>
      <div className="drill-cards">
        {drills.map(([id, name, description], i) => (
          <button
            key={id}
            className="hud-cut drill"
            onClick={() => {
              setSelected(i);
              dialog.current?.showModal();
            }}
          >
            <i className="anchors" />
            <small>
              0{i + 1}
              {" // "}
              {id}
            </small>
            <strong>{name}</strong>
            <span>{description}</span>
            <svg viewBox="0 0 180 112" fill="none" stroke="currentColor" aria-hidden="true">
              {i === 0 ? (
                <>
                  <path d="M14 91Q55 80 78 54T137 26" strokeWidth="2" />
                  <circle cx="137" cy="26" r="21" className="pulse-ring" />
                  <circle cx="137" cy="26" r="10" fill="currentColor" />
                  <circle className="flick-dot" r="5" fill="white" />
                </>
              ) : i === 1 ? (
                <>
                  <path d="M4 68C58 -55 88 159 169 33" strokeDasharray="5 5" strokeWidth="2" />
                  <g className="follow-dot">
                    <circle r="16" strokeDasharray="21 4" />
                    <circle r="7" fill="currentColor" />
                  </g>
                </>
              ) : (
                <>
                  <circle cx="97" cy="56" r="39" />
                  <circle cx="97" cy="56" r="27" strokeDasharray="3 4" />
                  <path d="M97 5V45M97 67V107M46 56H86M108 56H148" />
                  <circle className="micro-dot" cx="97" cy="56" r="6" fill="currentColor" />
                </>
              )}
            </svg>
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className="surface-elevated m-auto w-[min(90%,420px)] p-7 text-fg backdrop:bg-black/70"
        aria-labelledby="drill-title"
      >
        <h2 id="drill-title" className="section-title text-xl font-bold">
          {drills[selected][1]}
        </h2>
        <p className="my-5 text-dim">{drills[selected][3]}</p>
        <button className="btn-secondary" onClick={() => dialog.current?.close()}>
          <X size={16} />
          关闭
        </button>
      </dialog>
    </section>
  );
}
