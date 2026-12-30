import Link from 'next/link';
import { ThaliScroll } from '@/components/welcome/thali-scroll';

export const metadata = {
  title: 'FitCoach: fat loss around your food, budget and time',
  description:
    'A fat-loss coach that starts from the food already on your plate and tells you what it knows and what it is guessing.',
};

/**
 * Public welcome page.
 *
 * One cinematic moment (the thali scroll), then everything goes quiet: three
 * plain statements and a way in. The dark scene hands over to the app's white
 * page, the way the app itself looks once you are inside.
 */
const POINTS = [
  {
    title: 'Food you already eat',
    body: 'Dal, roti, paneer, idli. Plans are built from Indian home food, not imported meal kits.',
  },
  {
    title: 'A budget in rupees',
    body: 'Tell it what you spend in a week and every suggestion stays inside it.',
  },
  {
    title: 'Workouts that fit the time you have',
    body: 'Twenty minutes in a flat with no equipment still counts, and the plan says so.',
  },
];

export default function WelcomePage() {
  return (
    <main id="main">
      <ThaliScroll />

      <section className="gutter mx-auto max-w-5xl py-20 md:py-28">
        <h2 className="display max-w-[22ch] text-[2rem] leading-[1.1] md:text-[2.75rem]">
          Honest about what it knows, and what it is guessing.
        </h2>
        <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-12">
          {POINTS.map((p) => (
            <div key={p.title}>
              <h3 className="text-[17px] font-semibold" style={{ color: 'var(--fg)' }}>
                {p.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {p.body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-wrap items-center gap-4">
          <Link
            href="/login"
            className="inline-flex items-center rounded-full px-6 py-3 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ background: 'var(--primary)', color: '#fff' }}
          >
            Start your plan
          </Link>
        </div>
      </section>
    </main>
  );
}
