// Path prefixes whose Thai UI text has been moved to t() with English (plan Tasks 6–13). Task 15 sets ["src/"].
export const MIGRATED: string[] = [
  // Task 6: app frame and shared UI
  "src/layouts/", "src/components/", "src/hooks/", "src/lib/", "src/services/", "src/pages/Home.tsx", "src/pages/NotFound.tsx", "src/features/home/",
  // Task 7: shared features
  "src/features/announcements/", "src/features/whatsNew/", "src/features/notifications/", "src/features/auth/", "src/features/pwa/",
  "src/features/share/", "src/features/community/", "src/features/comments/", "src/features/favorites/", "src/features/balance/",
  "src/features/maintenance/", "src/features/seasonal/", "src/features/coach/", "src/features/dashboard/", "src/features/settings/",
  // Task 8: heroes, game data, stats
  "src/pages/Heroes.tsx", "src/pages/HeroDetail.tsx", "src/pages/GameData.tsx", "src/pages/GameDataDetail.tsx", "src/pages/PatchNotes.tsx",
  "src/pages/Stats.tsx", "src/features/heroes/", "src/features/gameData/", "src/features/stats/", "src/features/proStats/",
  // Task 9: Draft Assistant
  "src/pages/DraftAssistant.tsx", "src/features/draft/",
  // Task 10: Tier List
  "src/pages/TierList.tsx", "src/features/tierlist/",
  // Task 11: Counter, Matchup, Combo, Build
  "src/pages/CounterPick.tsx", "src/pages/Matchup.tsx", "src/pages/Combos.tsx", "src/pages/ItemBuild.tsx", "src/pages/BuildDetail.tsx", "src/pages/BuildEditor.tsx",
  "src/features/counter/", "src/features/matchup/", "src/features/combo/", "src/features/build/",
  // Task 12: account, community and misc pages
  "src/pages/Matches.tsx", "src/pages/Profile.tsx", "src/pages/PlayerProfile.tsx", "src/pages/UserByHandle.tsx", "src/pages/Favorites.tsx", "src/pages/Login.tsx", "src/pages/Register.tsx", "src/pages/ForgotPassword.tsx", "src/pages/ResetPassword.tsx", "src/pages/Notifications.tsx", "src/pages/Feed.tsx", "src/pages/Learn.tsx", "src/pages/GuideDetail.tsx", "src/pages/GuideEditor.tsx", "src/pages/MyGuides.tsx", "src/pages/Contact.tsx", "src/pages/DiscordLink.tsx", "src/pages/Settings.tsx",
  "src/features/matches/", "src/features/profile/", "src/types/",
  // Task 13: legal pages
  "src/pages/Legal.tsx",
];
