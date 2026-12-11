import React, { useEffect } from 'react';
import { Hero57 } from '@/components/blocks/hero-57';
import { Footer13 } from '@/components/blocks/footer-13';
import ShinyText from '@/components/ShinyText';

/**
 * Public landing for the Attendance portal.
 * Hero 57 + Footer 13 (sitemap, newsletter, status, locale).
 */
export default function LandingPage({ onGetStarted, onSeeHow }) {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    html.classList.add('landing-scroll');
    body.classList.add('landing-scroll');
    return () => {
      html.classList.remove('landing-scroll');
      body.classList.remove('landing-scroll');
    };
  }, []);

  return (
    <div className="min-h-[100dvh] w-full bg-black">
      <Hero57
        title={
          <>
            Attendance.
            <br />
            <ShinyText
              text="Your team, clocked with clarity."
              color="#b5b5b5"
              shineColor="#ffffff"
              speed={2}
              shineWidth={40}
              softness={0.8}
              trigger="loop"
              delay={0}
              angle={120}
              bands={1}
              glow={0}
              direction="left"
              easing="smooth"
              yoyo={false}
              followPointer={false}
              pauseOnHover={false}
              disabled={false}
              className="font-medium"
            />
          </>
        }
        description="See who's in, who's away, and how the day is tracking — presence, Intune signals, and live workforce data in one place."
        primaryCta={{ label: 'Sign in', href: '#' }}
        secondaryCta={{ label: 'See how it works', href: '#' }}
        onPrimaryClick={onGetStarted}
        onSecondaryClick={onSeeHow}
      />
      <Footer13 onSignIn={onGetStarted} />
    </div>
  );
}
