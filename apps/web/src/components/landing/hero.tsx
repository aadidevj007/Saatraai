'use client';

/**
 * Minimal landing hero & orbital Earth video backdrop.
 */

import { motion } from 'framer-motion';
import { ArrowRight, Globe2 } from 'lucide-react';
import { ButtonLink } from '@/components/ui';
import { WeatherCard, type WeatherState } from '@/components/landing/country-atlas';

export function LandingEarthBackdrop() {
  return (
    <div className="site-earth-backdrop" aria-hidden="true">
      <div className="site-earth-video-orbit">
        <video
          src="/saatraai-earth-loop.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="site-earth-video"
        />
      </div>
      <span className="site-earth-caption">ORBITAL EARTH FEED · SAATRAAI</span>
    </div>
  );
}

export function LandingHero({
  selectedCountryName,
  weatherState,
}: {
  selectedCountryName: string;
  weatherState?: WeatherState;
}) {
  return (
    <section
      className="landing-hero-section relative overflow-hidden border-b border-white/10 bg-[#05060a] text-white"
      style={{ minHeight: 'calc(100svh - 4rem)' }}
    >
      <LandingEarthBackdrop />

      <div className="relative z-10 mx-auto flex min-h-[calc(100svh-5rem)] max-w-7xl items-center justify-between gap-8 px-6 py-16 lg:py-24">
        <div className="max-w-[520px]">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
          >
            <div className="glass-option inline-flex items-center gap-2 rounded-full px-3.5 py-1.5">
              <Globe2 className="h-3.5 w-3.5 text-white" />
              <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-white/85">
                Earth Intelligence
              </span>
            </div>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22, delay: 0.06 }}
            className="display-font mt-6 max-w-[11ch] text-[48px] font-medium leading-[0.98] tracking-[-0.055em] text-white sm:text-[64px] xl:text-[74px]"
          >
            See what changed. Know why.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.12 }}
            className="mt-5 max-w-md text-[15.5px] leading-[1.7] text-white/75"
          >
            Explore a region with satellite scene metadata, rainfall context, and clear notes about what the data can support.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22, delay: 0.18 }}
            className="mt-8 flex flex-wrap items-center gap-3"
          >
            <ButtonLink
              href="/sign-in"
              variant="secondary"
              size="lg"
              className="glass-option border-white/30 bg-white/20 text-white hover:bg-white/30"
              icon={<ArrowRight className="h-4 w-4" />}
            >
              Start investigating
            </ButtonLink>
            <a
              href="#country-atlas"
              className="glass-option inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl px-6 text-[14px] text-white"
            >
              Explore globe
            </a>
          </motion.div>
        </div>

        {/* Right side live weather glass card floating alongside the Earth */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.2 }}
          className="hidden lg:flex flex-col items-end gap-4"
        >
          <WeatherCard
            countryName={selectedCountryName}
            weatherState={weatherState}
            className="w-[260px]"
          />
          <span className="rounded-full bg-black/45 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/75 backdrop-blur-md">
            Select a country in the atlas below
          </span>
        </motion.div>
      </div>
    </section>
  );
}
