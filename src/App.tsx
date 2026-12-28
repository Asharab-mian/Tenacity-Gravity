import { useCallback, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { GameCanvas } from './game/GameCanvas';
import { LoginPage } from './components/LoginPage';
import { WelcomePage } from './components/WelcomePage';
import { useMutePreference } from './hooks/useMutePreference';
import { loadProfile, saveProfile } from './lib/profile';
import type { AppView, UserProfile } from './types';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/**
 * Top-level flow:
 *   login (name + up to two triggers) → welcome (zero-gravity Markhor stage)
 *   → four-season 1000 m gameplay. A saved profile skips straight to the welcome
 *   stage; the "Change check-in" / profile-chip actions return to login.
 */
export default function App() {
  const { muted, toggleMuted } = useMutePreference();
  const [initialProfile] = useState<UserProfile | null>(() => loadProfile());
  const [profile, setProfile] = useState<UserProfile | null>(initialProfile);
  const [view, setView] = useState<AppView>(() => (initialProfile ? 'welcome' : 'login'));

  const handleLogin = useCallback((nextProfile: UserProfile) => {
    saveProfile(nextProfile);
    setProfile(nextProfile);
    setView('welcome');
  }, []);

  const handleEditCheckIn = useCallback(() => setView('login'), []);
  const handleStartGame = useCallback(() => setView('game'), []);
  const handleBackToWelcome = useCallback(() => setView('welcome'), []);

  const resolvedView: AppView = profile ? view : 'login';
  const checkInLabel =
    profile && profile.triggers.length > 0 ? profile.triggers.join(' + ') : 'Something brave';

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        {resolvedView === 'login' && (
          <motion.div
            key="login"
            className="min-h-dvh"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <LoginPage
              muted={muted}
              onToggleMute={toggleMuted}
              initialProfile={profile}
              onSubmit={handleLogin}
            />
          </motion.div>
        )}

        {resolvedView === 'welcome' && profile && (
          <motion.div
            key="welcome"
            className="min-h-dvh"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            <WelcomePage
              profile={profile}
              muted={muted}
              onToggleMute={toggleMuted}
              onEditProfile={handleEditCheckIn}
              onStart={handleStartGame}
            />
          </motion.div>
        )}

        {resolvedView === 'game' && profile && (
          <motion.div
            key="game"
            className="min-h-dvh"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
          >
            <GameCanvas
              struggle={checkInLabel}
              playerName={profile.name}
              muted={muted}
              onToggleMute={toggleMuted}
              onBack={handleBackToWelcome}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
