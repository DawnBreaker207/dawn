export type AchievementIconKey =
  | 'gamepad'
  | 'terminal'
  | 'coin'
  | 'heart'
  | 'joystick'
  | 'keyboard'
  | 'storm'
  | 'pen'
  | 'eye'
  | 'arrows'
  | 'help'
  | 'coffee'
  | 'shield'
  | 'cube'
  | 'pill'
  | 'crown';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  hint: string;
  xp: number;
  tier: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  icon: AchievementIconKey;
  secret?: boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'arcade-visitor',
    title: 'PLAYER ONE',
    desc: 'Entered the Trophy Room to inspect your quests.',
    hint: 'Visit the /arcade page.',
    xp: 50,
    tier: 'COMMON',
    icon: 'gamepad',
  },
  {
    id: 'terminal-pilot',
    title: 'SHELL PILOT',
    desc: 'Opened the Command Palette / Terminal.',
    hint: 'Press Ctrl+K or click Search in the top bar.',
    xp: 50,
    tier: 'COMMON',
    icon: 'terminal',
  },
  {
    id: 'first-coin',
    title: 'COIN DROPPER',
    desc: 'Inserted a coin in the Arcade Guestbook.',
    hint: 'Click + COIN on /guestbook.',
    xp: 75,
    tier: 'COMMON',
    icon: 'coin',
  },
  {
    id: 'blog-reactor',
    title: 'CHEERLEADER',
    desc: 'Dropped a reaction on an engineering article.',
    hint: 'Click any reaction button at the end of a blog post.',
    xp: 75,
    tier: 'COMMON',
    icon: 'heart',
  },
  {
    id: 'game-player',
    title: 'ARCADE GAMER',
    desc: 'Launched one of the playable mini-games.',
    hint: 'Try 2048, Boids, Maze, Quiz, Typing, or LB Defense.',
    xp: 75,
    tier: 'COMMON',
    icon: 'joystick',
  },
  {
    id: 'thock-enjoyer',
    title: 'THOCK ENJOYER',
    desc: 'Turned on the mechanical keyboard sound profile.',
    hint: 'Enable Keyboard sound inside the bottom-right Settings menu.',
    xp: 100,
    tier: 'RARE',
    icon: 'keyboard',
  },
  {
    id: 'storm-chaser',
    title: 'STORM CHASER',
    desc: 'Summoned the atmospheric weather overlay.',
    hint: 'Toggle Weather in Settings or type "rain" / "storm" in Ctrl+K.',
    xp: 100,
    tier: 'RARE',
    icon: 'storm',
  },
  {
    id: 'pixel-artist',
    title: 'PIXEL SIGNER',
    desc: 'Drew a retro 8-bit signature in the Guestbook.',
    hint: 'Open the pixel signature pad on /guestbook and draw a stroke.',
    xp: 100,
    tier: 'RARE',
    icon: 'pen',
  },
  {
    id: 'zen-reader',
    title: 'DEEP FOCUS',
    desc: 'Activated distraction-free Zen Mode.',
    hint: 'Press Z or click Zen Mode on any blog post.',
    xp: 100,
    tier: 'RARE',
    icon: 'eye',
  },
  {
    id: 'vim-navigator',
    title: 'VIM PURIST',
    desc: 'Scrolled the page using Vim j / k bindings.',
    hint: 'Press j or k on your keyboard while browsing.',
    xp: 125,
    tier: 'RARE',
    icon: 'arrows',
  },
  {
    id: 'shortcut-master',
    title: 'POWER USER',
    desc: 'Opened the hidden Keyboard Shortcuts modal.',
    hint: 'Press ? on your keyboard.',
    xp: 125,
    tier: 'RARE',
    icon: 'help',
  },
  {
    id: 'coffee-brewer',
    title: 'JAVA BARISTA',
    desc: 'Brewed a fresh cup of ASCII coffee in the terminal.',
    hint: 'Open Terminal (Ctrl+K) and type: coffee',
    xp: 125,
    tier: 'EPIC',
    icon: 'coffee',
    secret: true,
  },
  {
    id: 'sudo-rebel',
    title: 'ROOT REBEL',
    desc: 'Tried running sudo on DawnBreaker’s blog.',
    hint: 'Open Terminal (Ctrl+K) and type: sudo rm -rf /',
    xp: 150,
    tier: 'EPIC',
    icon: 'shield',
    secret: true,
  },
  {
    id: 'lab-explorer',
    title: 'SYSTEM ARCHITECT',
    desc: 'Explored 3 different interactive 2.5D Labs.',
    hint: 'Visit 3 different /lab/* simulation pages.',
    xp: 150,
    tier: 'EPIC',
    icon: 'cube',
    secret: true,
  },
  {
    id: 'matrix-hacker',
    title: 'RED PILL',
    desc: 'Unlocked the secret Phosphor Matrix CRT theme.',
    hint: 'Open Terminal (Ctrl+K) and type: theme matrix',
    xp: 200,
    tier: 'LEGENDARY',
    icon: 'pill',
    secret: true,
  },
  {
    id: 'konami-code',
    title: '30 LIVES',
    desc: 'Triggered the secret Konami Code confetti fireworks.',
    hint: 'Press ↑↑↓↓←→←→BA, type "konami" outside inputs, or click Test Fireworks inside ? modal.',
    xp: 250,
    tier: 'LEGENDARY',
    icon: 'crown',
    secret: true,
  },
];

export const TOTAL_ACHIEVEMENT_XP = ACHIEVEMENTS.reduce((sum, a) => sum + a.xp, 0);
