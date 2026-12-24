export type ReportVerdict = 'sigur' | 'neutru' | 'spam' | 'teapa';
export type RiskLevel = 'sigur' | 'neutru' | 'suspect' | 'spam' | 'teapa';

export const REPORT_CATEGORIES = [
  'Curier',
  'Bancă',
  'Telemarketing',
  'Țeapă / Phishing',
  'Apel silențios',
  'Sondaj',
  'Firmă / Servicii',
  'Altele',
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const VALID_VERDICTS: ReportVerdict[] = ['sigur', 'neutru', 'spam', 'teapa'];

export interface RiskSummary {
  score: number; // 0 (sigur) -> 100 (pericol maxim)
  label: RiskLevel;
  title: string;
  shortDescription: string;
  badgeClasses: string;
  barClasses: string;
  accentTextClasses: string;
}

export function calculateRiskMetrics(counts: {
  safeCount: number;
  neutralCount: number;
  spamCount: number;
  scamCount: number;
}): { score: number; label: RiskLevel } {
  const total = counts.safeCount + counts.neutralCount + counts.spamCount + counts.scamCount;
  if (total === 0) {
    return { score: 0, label: 'neutru' };
  }

  // Weighted risk score (0 to 100)
  // sigur = 5, neutru = 32, spam = 76, teapa = 98
  const weightedSum =
    counts.safeCount * 5 +
    counts.neutralCount * 32 +
    counts.spamCount * 76 +
    counts.scamCount * 98;

  // Apply mild confidence dampening when only 1 report exists for extreme edge cases
  const rawScore = Math.round(weightedSum / total);
  const score = Math.max(0, Math.min(100, rawScore));

  let label: RiskLevel = 'neutru';
  if (score <= 22) {
    label = 'sigur';
  } else if (score <= 44) {
    label = 'neutru';
  } else if (score <= 64) {
    label = 'suspect';
  } else if (score <= 84) {
    label = 'spam';
  } else {
    label = 'teapa';
  }

  // If majority are explicitly scam, elevate at least to spam/teapa
  if (counts.scamCount > 0 && counts.scamCount / total >= 0.5 && score >= 75) {
    label = 'teapa';
  }

  return { score, label };
}

export function getRiskPresentation(label: string, score: number, reportCount: number): RiskSummary {
  if (reportCount === 0) {
    return {
      score: 0,
      label: 'neutru',
      title: 'Fără raportări încă',
      shortDescription: 'Acest număr nu a fost raportat încă de comunitate. Fii primul care adaugă un verdict.',
      badgeClasses: 'bg-slate-800/90 text-slate-300 border border-slate-700',
      barClasses: 'bg-slate-600',
      accentTextClasses: 'text-slate-300',
    };
  }

  switch (label) {
    case 'sigur':
      return {
        score,
        label: 'sigur',
        title: 'Sigur',
        shortDescription: 'Majoritatea utilizatorilor au raportat acest număr ca fiind legitim și sigur.',
        badgeClasses: 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/70',
        barClasses: 'bg-emerald-500',
        accentTextClasses: 'text-emerald-400',
      };
    case 'suspect':
      return {
        score,
        label: 'suspect',
        title: 'Suspect',
        shortDescription: 'Există semnale mixte sau apeluri suspecte raportate de utilizatori. Răspunde cu prudență.',
        badgeClasses: 'bg-amber-950/70 text-amber-300 border border-amber-800/70',
        barClasses: 'bg-amber-400',
        accentTextClasses: 'text-amber-400',
      };
    case 'spam':
      return {
        score,
        label: 'spam',
        title: 'Spam',
        shortDescription: 'Număr raportat frecvent pentru apeluri nesolicitate, telemarketing agresiv sau deranjante.',
        badgeClasses: 'bg-orange-950/70 text-orange-300 border border-orange-800/70',
        barClasses: 'bg-orange-500',
        accentTextClasses: 'text-orange-400',
      };
    case 'teapa':
      return {
        score,
        label: 'teapa',
        title: 'Țeapă / Risc ridicat',
        shortDescription: 'Atenție! Raportat pentru tentativă de fraudă, phishing sau escrocherie. Nu oferi date personale sau bancare.',
        badgeClasses: 'bg-red-950/70 text-red-300 border border-red-800/70',
        barClasses: 'bg-red-500',
        accentTextClasses: 'text-red-400',
      };
    default:
      return {
        score,
        label: 'neutru',
        title: 'Neutru',
        shortDescription: 'Număr cu evaluări neutre sau informaționale din partea comunității.',
        badgeClasses: 'bg-slate-800/90 text-slate-200 border border-slate-700',
        barClasses: 'bg-slate-500',
        accentTextClasses: 'text-slate-300',
      };
  }
}

export function getVerdictLabel(verdict: string): string {
  switch (verdict) {
    case 'sigur':
      return 'Sigur';
    case 'neutru':
      return 'Neutru';
    case 'spam':
      return 'Spam';
    case 'teapa':
      return 'Țeapă';
    default:
      return 'Neutru';
  }
}

export function getVerdictTextClass(verdict: string): string {
  switch (verdict) {
    case 'sigur':
      return 'text-emerald-400';
    case 'spam':
      return 'text-orange-400';
    case 'teapa':
      return 'text-red-400';
    default:
      return 'text-slate-400';
  }
}
