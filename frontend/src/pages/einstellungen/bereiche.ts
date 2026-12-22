// How the administration is divided: areas in the sidebar, parts inside them.

// An area is an entry in the sidebar, a part is a topic group inside it.
// Fifteen entries were no longer a structure but a list one had to search,
// because some of them consisted of a single setting. The parts have stayed,
// several of them now sit one below the other on one page.
export type Bereich =
  | "uebersicht"
  | "konten"
  | "zugang"
  | "inhalte"
  | "datenbank"
  | "lizenz"
  | "protokoll"
  | "integrationen"
  | "system";

export type Teil =
  | "uebersicht"
  | "nutzer"
  | "gruppen"
  | "zusammen"
  | "zweitfaktor"
  | "sicherheit"
  | "anmeldungen"
  | "ldap"
  | "sitzungen"
  | "datenbank"
  | "suche"
  | "anhaenge"
  | "lizenz"
  | "protokoll"
  | "system"
  | "webhooks"
  | "wartung";

export const BEREICHE: { id: Bereich; title: string; unter: string; teile: Teil[] }[] = [
  { id: "uebersicht", title: "Overview", unter: "Figures and state", teile: ["uebersicht"] },
  {
    id: "konten",
    title: "Accounts",
    unter: "Users, roles, groups",
    teile: ["nutzer", "gruppen"],
  },
  // Whatever stands here settles a single question: who gets in and with what.
  // Registration, directory, attempts and running sessions are four answers to
  // it and used to sit in four places.
  {
    id: "zugang",
    title: "Access",
    unter: "Second factor, registration, directory, sessions",
    teile: ["zweitfaktor", "sicherheit", "ldap", "anmeldungen", "sitzungen"],
  },
  {
    id: "inhalte",
    title: "Content",
    unter: "Collaboration, search, flashcards, attachments",
    teile: ["zusammen", "suche", "anhaenge"],
  },
  {
    id: "datenbank",
    title: "Database",
    unter: "PostgreSQL, tables, usage",
    teile: ["datenbank"],
  },
  { id: "lizenz", title: "Licence", unter: "Scope, term", teile: ["lizenz"] },
  // The audit trail used to be a page of its own, with its own row in the
  // sidebar -- the one administrative matter that did not sit in the
  // administration. An area of its own and no appendix to System: whoever opens
  // it is not looking for a setting but for an event.
  {
    id: "protokoll",
    title: "Audit log",
    unter: "Actions and changes",
    teile: ["protokoll"],
  },
  // What this instance tells other services. API keys, the way in for them,
  // belong to each account and sit under My account.
  {
    id: "integrationen",
    title: "Integrations",
    unter: "Webhooks for n8n and other services",
    teile: ["webhooks"],
  },
  {
    id: "system",
    title: "System",
    unter: "config.conf, restart, backup",
    teile: ["system", "wartung"],
  },
];

// The heading of a topic group, as soon as several of them sit on one page. On
// a page with only one part it would repeat the sidebar entry and is therefore
// left out.
export const TEIL_TITEL: Record<Teil, string> = {
  uebersicht: "Overview",
  nutzer: "Users and roles",
  gruppen: "Groups",
  zusammen: "Collaboration",
  zweitfaktor: "Second factor",
  sicherheit: "Registration and session length",
  ldap: "Directory (LDAP / AD)",
  anmeldungen: "Sign-in attempts",
  sitzungen: "Running sessions",
  datenbank: "Database",
  suche: "Search",
  anhaenge: "Attachments",
  lizenz: "Licence",
  protokoll: "Audit log",
  system: "Configuration",
  wartung: "Maintenance",
  webhooks: "Webhooks",
};

// The old addresses stay valid. A bookmark on /einstellungen/ldap and the two
// redirects out of the workspace should not land on the overview but where the
// matter now sits.
export const ALTE_ADRESSE: Record<string, Bereich> = {
  // The appearance is no longer an administrative matter but sits under My
  // account. A bookmark on it should still arrive somewhere.
  aussehen: "uebersicht",
  nutzer: "konten",
  gruppen: "konten",
  sicherheit: "zugang",
  ldap: "zugang",
  anmeldungen: "zugang",
  sitzungen: "zugang",
  zusammen: "inhalte",
  suche: "inhalte",
  anhaenge: "inhalte",
  wartung: "system",
};
