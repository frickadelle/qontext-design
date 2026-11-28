import type { BrandSystemProfile } from '../types/brandSystem';
import { extractDisplayDomain } from '../components/onboarding/onboardingFlowUtils';
import { resolveVoiceSignals } from './brandExports';
import type { CustomerEmailDraft, EmailTemplateKind } from './emailSystem';

export function detectEmailLanguageMode(profile: BrandSystemProfile): 'de-du' | 'de-sie' | 'en' {
  const signals = resolveVoiceSignals(profile);
  const pronoun = signals.pronoun.toLowerCase();
  if (pronoun.includes('du')) return 'de-du';
  if (pronoun.includes('sie')) return 'de-sie';
  const textSample = `${profile.master.tagline} ${profile.master.intent.voiceRules.join(' ')}`.toLowerCase();
  if (/\b(dein|einfach|auto|abonnieren|entdecken)\b/.test(textSample)) return 'de-du';
  return 'en';
}

export function sanitizeEmailCopyForVoice(text: string, avoid: string[]): string {
  let out = text;
  const avoidLower = avoid.join(' ').toLowerCase();
  if (avoidLower.includes('emoji')) {
    out = out.replace(/\p{Extended_Pictographic}/gu, '').replace(/\s{2,}/g, ' ').trim();
  }
  if (avoidLower.includes('exclamation')) {
    out = out.replace(/!+/g, '.');
  }
  return out;
}

function formatHeadlineCase(text: string, headingCase: string): string {
  return /uppercase/i.test(headingCase) ? text.toUpperCase() : text;
}

export function buildTemplateEmailDraft(
  profile: BrandSystemProfile,
  kind: EmailTemplateKind
): CustomerEmailDraft {
  const { master } = profile;
  const brand = master.brandName || 'Brand';
  const signals = resolveVoiceSignals(profile);
  const lang = detectEmailLanguageMode(profile);
  const ctaPrimary = signals.ctaVerbs[0] || (lang === 'en' ? 'Get started' : 'Loslegen');
  const ctaSecondary = signals.ctaVerbs[1] || ctaPrimary;
  const domain = profile.sourceUrl
    ? extractDisplayDomain(profile.sourceUrl)
    : `${brand.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'brand'}.com`;
  const ctaUrl = `https://${domain}`;

  const clean = (s: string) => sanitizeEmailCopyForVoice(s, signals.avoid);
  const head = (s: string) => formatHeadlineCase(clean(s), signals.headingCase);

  if (lang === 'de-du') {
    const templates: Record<EmailTemplateKind, CustomerEmailDraft> = {
      welcome: {
        templateKind: 'welcome',
        subject: clean(`Willkommen bei ${brand}`),
        preheader: clean(`${master.tagline} — Dein Zugang ist startklar.`),
        eyebrow: 'Onboarding',
        headline: head('Schön, dass du dabei bist'),
        greeting: 'Hallo Alex,',
        paragraphs: [
          clean(`dein Konto bei ${brand} ist eingerichtet. ${master.tagline}`),
          clean('In deinem Bereich findest du alle nächsten Schritte übersichtlich an einem Ort — ohne Papierkram.'),
        ],
        details: [
          { label: 'Status', value: 'Aktiviert' },
          { label: 'Nächster Schritt', value: 'Profil & Auswahl prüfen' },
          { label: 'Support', value: `support@${domain}` },
        ],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Fragen? Antworte einfach direkt auf diese E-Mail — wir helfen dir schnell weiter.'),
        generatedBy: 'design-system',
      },
      confirmation: {
        templateKind: 'confirmation',
        subject: clean(`Deine Bestätigung von ${brand}`),
        preheader: clean('Alle Details auf einen Blick — dein Termin steht.'),
        eyebrow: 'Bestätigung',
        headline: head('Alles ist für dich reserviert'),
        greeting: 'Hallo Alex,',
        paragraphs: [
          clean(`vielen Dank für deine Buchung bei ${brand}. Wir haben alle Angaben geprüft und direkt für dich bestätigt.`),
          clean('Du kannst deine Übersicht jederzeit online anpassen oder Dokumente herunterladen.'),
        ],
        details: [
          { label: 'Referenz', value: '#QN-4821' },
          { label: 'Termin', value: 'Montag, 10:00 – 12:00 Uhr' },
          { label: 'Konditionen', value: 'Alles inklusive, transparent' },
        ],
        ctaLabel: clean(ctaSecondary),
        ctaUrl,
        footnote: clean('Änderungen sind bis 48 Stunden vorher direkt in deinem Konto möglich.'),
        generatedBy: 'design-system',
      },
      update: {
        templateKind: 'update',
        subject: clean(`Neu bei ${brand}: Ein klarer Überblick`),
        preheader: clean('Kurz zusammengefasst, was sich für dich verbessert.'),
        eyebrow: 'Produkt-Update',
        headline: head(`Neuigkeiten für dein Erlebnis mit ${brand}`),
        greeting: 'Hallo Alex,',
        paragraphs: [
          clean(`wir haben deinen Ablauf bei ${brand} weiter vereinfacht, damit du schneller ans Ziel kommst.`),
          clean('Alle neuen Optionen stehen dir ab sofort direkt in deinem Konto zur Verfügung.'),
        ],
        details: [
          { label: 'Verfügbar ab', value: 'Sofort' },
          { label: 'Bereich', value: 'Kundenportal' },
        ],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Du erhältst diese Nachricht als registrierte Kundin oder registrierter Kunde.'),
        generatedBy: 'design-system',
      },
      reminder: {
        templateKind: 'reminder',
        subject: clean(`Kurze Erinnerung von ${brand}`),
        preheader: clean('Ein Schritt fehlt noch — dauert weniger als 2 Minuten.'),
        eyebrow: 'Nächster Schritt',
        headline: head('Noch ein kurzer Schritt bis zum Start'),
        greeting: 'Hallo Alex,',
        paragraphs: [
          clean(`damit alles pünktlich klappt, bestätige bitte noch kurz deine Angaben bei ${brand}.`),
          clean('Der Vorgang dauert weniger als zwei Minuten und ist komplett digital.'),
        ],
        details: [
          { label: 'Offener Punkt', value: 'Angaben final bestätigen' },
          { label: 'Frist', value: 'In 3 Tagen' },
        ],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Falls du das bereits erledigt hast, kannst du diese Nachricht einfach ignorieren.'),
        generatedBy: 'design-system',
      },
    };
    return templates[kind];
  }

  if (lang === 'de-sie') {
    const templates: Record<EmailTemplateKind, CustomerEmailDraft> = {
      welcome: {
        templateKind: 'welcome',
        subject: clean(`Willkommen bei ${brand}`),
        preheader: clean(`${master.tagline} — Ihr Zugang ist bereit.`),
        eyebrow: 'Willkommen',
        headline: head(`Ihr Einstieg bei ${brand}`),
        greeting: 'Guten Tag Alex,',
        paragraphs: [
          clean(`vielen Dank für Ihre Registrierung bei ${brand}. ${master.tagline}`),
          clean('In Ihrem persönlichen Bereich finden Sie alle wichtigen Informationen und nächsten Schritte.'),
        ],
        details: [
          { label: 'Konto', value: 'Aktiv' },
          { label: 'Nächster Schritt', value: 'Übersicht öffnen' },
        ],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Bei Rückfragen erreichen Sie unser Team jederzeit per Antwort auf diese E-Mail.'),
        generatedBy: 'design-system',
      },
      confirmation: {
        templateKind: 'confirmation',
        subject: clean(`Ihre Bestätigung von ${brand}`),
        preheader: clean('Alle Eckdaten Ihrer Anfrage im Überblick.'),
        eyebrow: 'Bestätigung',
        headline: head('Ihre Anfrage wurde bestätigt'),
        greeting: 'Guten Tag Alex,',
        paragraphs: [
          clean(`wir bestätigen hiermit Ihre Auswahl bei ${brand}. Nachfolgend finden Sie die wichtigsten Daten.`),
        ],
        details: [
          { label: 'Referenz', value: '#QN-4821' },
          { label: 'Status', value: 'Bestätigt' },
        ],
        ctaLabel: clean(ctaSecondary),
        ctaUrl,
        footnote: clean('Weitere Dokumente stehen in Ihrem Kundenbereich bereit.'),
        generatedBy: 'design-system',
      },
      update: {
        templateKind: 'update',
        subject: clean(`Aktuelle Neuerungen bei ${brand}`),
        preheader: clean('Die wichtigsten Verbesserungen kompakt zusammengefasst.'),
        eyebrow: 'Update',
        headline: head(`Neues in Ihrem ${brand} Bereich`),
        greeting: 'Guten Tag Alex,',
        paragraphs: [
          clean(`wir haben neue Funktionen bei ${brand} freigeschaltet, die Ihren Ablauf weiter vereinfachen.`),
        ],
        details: [{ label: 'Status', value: 'Ab sofort aktiv' }],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Sie können Ihre E-Mail-Einstellungen jederzeit im Konto anpassen.'),
        generatedBy: 'design-system',
      },
      reminder: {
        templateKind: 'reminder',
        subject: clean(`Erinnerung: Nächster Schritt bei ${brand}`),
        preheader: clean('Bitte schließen Sie Ihre Angaben kurz ab.'),
        eyebrow: 'Erinnerung',
        headline: head('Bitte prüfen Sie Ihren offenen Schritt'),
        greeting: 'Guten Tag Alex,',
        paragraphs: [
          clean(`für einen reibungslosen Ablauf bitten wir Sie um eine kurze Bestätigung in Ihrem ${brand} Konto.`),
        ],
        details: [{ label: 'Frist', value: 'In 3 Tagen' }],
        ctaLabel: clean(ctaPrimary),
        ctaUrl,
        footnote: clean('Sollten Sie den Schritt bereits abgeschlossen haben, ist nichts weiter zu tun.'),
        generatedBy: 'design-system',
      },
    };
    return templates[kind];
  }

  const templates: Record<EmailTemplateKind, CustomerEmailDraft> = {
    welcome: {
      templateKind: 'welcome',
      subject: clean(`Welcome to ${brand}`),
      preheader: clean(`${master.tagline} — Your workspace is ready.`),
      eyebrow: 'Onboarding',
      headline: head(`Get started with ${brand}`),
      greeting: 'Hi Alex,',
      paragraphs: [
        clean(`Your ${brand} account is live. ${master.tagline}`),
        clean('Everything you need for your first setup is ready in one place so your team can move without friction.'),
      ],
      details: [
        { label: 'Status', value: 'Active' },
        { label: 'Next step', value: 'Complete quick setup' },
        { label: 'Support', value: `support@${domain}` },
      ],
      ctaLabel: clean(ctaPrimary),
      ctaUrl,
      footnote: clean('Need help getting set up? Reply directly to this email and our team will assist.'),
      generatedBy: 'design-system',
    },
    confirmation: {
      templateKind: 'confirmation',
      subject: clean(`Confirmed: Your ${brand} summary`),
      preheader: clean('Everything is locked in — review your details below.'),
      eyebrow: 'Confirmation',
      headline: head('Your order is confirmed'),
      greeting: 'Hi Alex,',
      paragraphs: [
        clean(`Thank you for choosing ${brand}. We have verified your details and scheduled the next step.`),
        clean('You can review or update your preferences anytime from your account.'),
      ],
      details: [
        { label: 'Reference', value: '#QN-4821' },
        { label: 'Schedule', value: 'Monday, 10:00 AM' },
        { label: 'Plan', value: 'All-inclusive standard' },
      ],
      ctaLabel: clean(ctaSecondary),
      ctaUrl,
      footnote: clean('Changes can be made up to 48 hours beforehand in your portal.'),
      generatedBy: 'design-system',
    },
    update: {
      templateKind: 'update',
      subject: clean(`What is new in ${brand}`),
      preheader: clean('A focused summary of the latest improvements for your workflow.'),
      eyebrow: 'Product update',
      headline: head(`Designed to keep ${brand} effortless`),
      greeting: 'Hi Alex,',
      paragraphs: [
        clean(`We just shipped a cleaner, faster way to manage your experience with ${brand}.`),
        clean('All improvements are live in your account today with zero migration required.'),
      ],
      details: [
        { label: 'Availability', value: 'Live now' },
        { label: 'Scope', value: 'Customer workspace' },
      ],
      ctaLabel: clean(ctaPrimary),
      ctaUrl,
      footnote: clean('You are receiving this product update because you have an active account.'),
      generatedBy: 'design-system',
    },
    reminder: {
      templateKind: 'reminder',
      subject: clean(`Action needed: Finish your ${brand} setup`),
      preheader: clean('One quick step left — takes under 2 minutes.'),
      eyebrow: 'Action required',
      headline: head('One quick step to finish up'),
      greeting: 'Hi Alex,',
      paragraphs: [
        clean(`To keep everything on schedule, please confirm your remaining details in ${brand}.`),
        clean('It takes less than two minutes and unlocks your full experience immediately.'),
      ],
      details: [
        { label: 'Pending item', value: 'Verify account details' },
        { label: 'Due by', value: 'In 3 days' },
      ],
      ctaLabel: clean(ctaPrimary),
      ctaUrl,
      footnote: clean('If you have already completed this step, you can safely ignore this message.'),
      generatedBy: 'design-system',
    },
  };
  return templates[kind];
}
