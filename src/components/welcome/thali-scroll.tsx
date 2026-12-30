'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import s from './thali-scroll.module.css';

/**
 * The welcome page's one cinematic moment.
 *
 * A steel thali, seen from above, tilts toward you as you scroll. Its bowls
 * lift off the plate and show what each one is worth in protein and rupees,
 * then fly away, and the plate's rim becomes the calorie ring the app draws
 * on Today. The story is the product: real food, counted honestly, adding up
 * to one number for the day.
 *
 * Built with CSS 3D transforms driven by a single custom property, --p (scroll
 * progress through the pinned section). No animation library, no WebGL. With
 * reduced motion the plate sits still, tilted and labelled.
 *
 * The figures are an illustrative example, so they are marked "estimated" in
 * the app's amber, the same colour the app uses for estimates.
 */

type Item = {
  name: string;
  protein: number;
  rupees: number;
  food: string;
  x: string;
  y: string;
  size: string;
  lift: string;
  dx: string;
  dy: string;
  flat?: boolean;
};

const ITEMS: Item[] = [
  {
    name: 'Dal',
    protein: 9,
    rupees: 14,
    food: 'radial-gradient(circle at 40% 35%, #f6c445, #d99a1c 70%, #b57a10)',
    x: '30%',
    y: '30%',
    size: '26%',
    lift: '14vmin',
    dx: '-60vmin',
    dy: '-40vmin',
  },
  {
    name: 'Paneer bhurji',
    protein: 14,
    rupees: 28,
    food: 'radial-gradient(circle at 30% 30%, #fff6dc 0 12%, transparent 13%), radial-gradient(circle at 62% 55%, #fff1cf 0 11%, transparent 12%), radial-gradient(circle at 45% 70%, #ffe9b8 0 10%, transparent 11%), radial-gradient(circle, #f1d28a, #d9a94e)',
    x: '68%',
    y: '32%',
    size: '27%',
    lift: '20vmin',
    dx: '60vmin',
    dy: '-45vmin',
  },
  {
    name: 'Sabzi',
    protein: 3,
    rupees: 10,
    food: 'radial-gradient(circle at 35% 40%, #8fbf5a 0 14%, transparent 15%), radial-gradient(circle at 65% 60%, #6d9e3c 0 13%, transparent 14%), radial-gradient(circle, #5d8a33, #3f6a22)',
    x: '72%',
    y: '70%',
    size: '24%',
    lift: '11vmin',
    dx: '65vmin',
    dy: '40vmin',
  },
  {
    name: 'Rice',
    protein: 4,
    rupees: 6,
    food: 'radial-gradient(circle at 40% 35%, #ffffff, #eee9e0 60%, #d8d1c4)',
    x: '36%',
    y: '70%',
    size: '30%',
    lift: '8vmin',
    dx: '-65vmin',
    dy: '45vmin',
    flat: true,
  },
  {
    name: 'Curd',
    protein: 4,
    rupees: 4,
    food: 'radial-gradient(circle at 40% 35%, #ffffff, #f2f0ea 70%, #e1ddd2)',
    x: '50%',
    y: '52%',
    size: '19%',
    lift: '6vmin',
    dx: '0vmin',
    dy: '-70vmin',
  },
];

const TOTAL_PROTEIN = ITEMS.reduce((n, i) => n + i.protein, 0);
const TOTAL_RUPEES = ITEMS.reduce((n, i) => n + i.rupees, 0);

export function ThaliScroll() {
  const track = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const span = rect.height - window.innerHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;
      el.style.setProperty('--p', p.toFixed(4));
      setStage(p < 0.16 ? 0 : p < 0.56 ? 1 : 2);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <div ref={track} className={s.track} style={{ ['--p' as string]: 0 }}>
        <div className={s.stage}>
          <div className={s.hint}>
            <span className={s.brand}>FitCoach</span>
            <Link href="/login" className={s.signin}>
              Sign in
            </Link>
          </div>

          <div className={s.glow} aria-hidden />

          <div className={s.scene} aria-hidden>
            <div className={s.plate} />

            <svg className={s.ring} viewBox="0 0 100 100">
              <circle
                className={s.ringTrack}
                cx="50"
                cy="50"
                r="46"
                fill="none"
                strokeWidth="3"
                pathLength={100}
              />
              <circle
                className={s.ringFill}
                cx="50"
                cy="50"
                r="46"
                fill="none"
                strokeWidth="3"
                pathLength={100}
              />
            </svg>

            {ITEMS.map((item) => (
              <div
                key={item.name}
                className={`${s.bowl} ${item.flat ? s.flat : ''}`}
                style={
                  {
                    '--x': item.x,
                    '--y': item.y,
                    '--s': item.size,
                    '--lift': item.lift,
                    '--dx': item.dx,
                    '--dy': item.dy,
                    '--food': item.food,
                  } as React.CSSProperties
                }
              >
                <div className={s.katori} />
                <div className={s.food} />
                <span className={s.label}>
                  <strong>
                    {item.name} <span className={s.phonePrice}>₹{item.rupees}</span>
                  </strong>
                  <span>
                    {item.protein} g protein, <span className={s.est}>₹{item.rupees}</span>
                  </span>
                </span>
              </div>
            ))}

            <div className={s.readout}>
              <b>1,480</b>
              <span>of 1,800 kcal today</span>
            </div>
          </div>

          <div className={s.captions}>
            <div className={s.caption} data-on={stage === 0}>
              <h1>Dinner for ₹{TOTAL_RUPEES}.</h1>
              <p>A fat-loss coach that starts from the food already on your plate.</p>
            </div>
            <div className={s.caption} data-on={stage === 1} aria-hidden={stage !== 1}>
              <h2>Every bowl, counted.</h2>
              <p>
                {TOTAL_PROTEIN} g of protein across five bowls. Prices in amber are estimates, and the app
                says so.
              </p>
            </div>
            <div className={s.caption} data-on={stage === 2} aria-hidden={stage !== 2}>
              <h2>One number for the day.</h2>
              <p>Meals, money and workouts add up to a single ring you can actually keep.</p>
            </div>
          </div>
        </div>
      </div>
      <div className={s.handover} aria-hidden />
    </>
  );
}
