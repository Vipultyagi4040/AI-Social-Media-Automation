import type { ClaimFlag } from './types.js';

interface ClaimRule {
  category: string;
  severity: 'high' | 'medium' | 'low';
  pattern: RegExp;
  reason: string;
}

const CLAIM_RULES: ClaimRule[] = [
  {
    category: 'Absolute / Guaranteed Claim',
    severity: 'high',
    pattern:
      /\b(100%\s*effective|guaranteed\s+results?|risk[\s-]*free|no\s+side\s+effects?|zero\s+side\s+effects?|guaranteed\s+to\s+work|never\s+fails)\b/gi,
    reason:
      'Absolute or guaranteed outcome claims are restricted unless substantiation is explicitly documented.',
  },
  {
    category: 'Medical / Cure Claim',
    severity: 'high',
    pattern:
      /\b(cures?|treats?|heals?|clinically\s+proven|miracle\s+cure|prevents?\s+disease|lose\s+\d+\s*(?:kg|lbs?|pounds?)\s+in\s+\d+\s*(?:days?|weeks?))\b/gi,
    reason:
      'Health, medical, or rapid weight-loss claims require verified clinical evidence and violate platform ad policies.',
  },
  {
    category: 'Financial Guarantee',
    severity: 'high',
    pattern:
      /\b(guaranteed\s+returns?|double\s+your\s+money|risk[\s-]*free\s+profit|get\s+rich\s+quick|100%\s*roi)\b/gi,
    reason:
      'Guaranteed financial return claims are high-risk and prohibited without regulated disclosures.',
  },
  {
    category: 'Unverified Certification / Award',
    severity: 'high',
    pattern:
      /\b(fda\s+approved|iso\s+certified|award[\s-]*winning|officially\s+certified|patented\s+formula)\b/gi,
    reason:
      'Certifications, approvals, or awards must appear in the provided business profile before being claimed.',
  },
  {
    category: 'Unsubstantiated Superlative',
    severity: 'medium',
    pattern:
      /(?:#1\b|\bnumber\s+one\b|\bbest\s+in\s+the\s+world\b|\bworld'?s\s+best\b|\bunmatched\s+results?\b|\bindustry[\s-]*leading\b)/gi,
    reason:
      'Superlative claims like "#1" or "best in the world" need verifiable proof in the business details.',
  },
  {
    category: 'Fake Urgency / Unverified Statistic',
    severity: 'medium',
    pattern:
      /\b(only\s+\d+\s+left|limited\s+to\s+\d+\s+spots?|act\s+now\s+before\s+it'?s\s+gone|\d+%\s+(?:faster|better|more\s+effective|of\s+customers|success\s+rate))\b/gi,
    reason:
      'Specific scarcity counts or performance percentages were not found in the business profile.',
  },
  {
    category: 'Soft Absolute',
    severity: 'low',
    pattern: /\b(always\s+works|instant\s+results?|overnight\s+success)\b/gi,
    reason:
      'Broad promises like "instant results" may raise compliance flags; consider more measured wording.',
  },
];

function isSupportedByBusinessContext(matchText: string, businessContext: string): boolean {
  const normalizedMatch = matchText.trim().toLowerCase();
  const normalizedContext = businessContext.toLowerCase();
  return normalizedContext.includes(normalizedMatch);
}

/**
 * Layer 1 deterministic claims validator.
 * Scans caption + CTA + hashtags for risky patterns that are not backed by the business profile.
 */
export function runRuleBasedClaimsValidation(
  contentText: string,
  businessContext: string,
): ClaimFlag[] {
  const flags: ClaimFlag[] = [];
  const seen = new Set<string>();

  for (const rule of CLAIM_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(contentText)) !== null) {
      const claim = match[0].trim();
      const dedupeKey = `${rule.category}:${claim.toLowerCase()}`;
      if (seen.has(dedupeKey)) {
        continue;
      }
      if (isSupportedByBusinessContext(claim, businessContext)) {
        continue;
      }
      seen.add(dedupeKey);
      flags.push({
        claim,
        reason: rule.reason,
        severity: rule.severity,
        layer: 'rule',
        category: rule.category,
      });
    }
  }

  return flags;
}

export function mergeValidationFlags(ruleFlags: ClaimFlag[], llmFlags: ClaimFlag[]): ClaimFlag[] {
  const merged: ClaimFlag[] = [...ruleFlags];
  const existingClaims = new Set(ruleFlags.map((f) => f.claim.toLowerCase()));

  for (const flag of llmFlags) {
    const key = flag.claim.trim().toLowerCase();
    if (!existingClaims.has(key)) {
      existingClaims.add(key);
      merged.push(flag);
    }
  }

  return merged;
}

export function buildValidationSummary(flags: ClaimFlag[]) {
  const highCount = flags.filter((f) => f.severity === 'high').length;
  const mediumCount = flags.filter((f) => f.severity === 'medium').length;
  const lowCount = flags.filter((f) => f.severity === 'low').length;

  const blocked = highCount > 0;
  const passed = flags.length === 0;

  let summary = 'No unsupported claims detected.';
  if (flags.length > 0) {
    const parts: string[] = [];
    if (highCount > 0) parts.push(`${highCount} high-severity`);
    if (mediumCount > 0) parts.push(`${mediumCount} medium-severity`);
    if (lowCount > 0) parts.push(`${lowCount} low-severity`);
    summary = blocked
      ? `Approval blocked: ${parts.join(', ')} claim(s) require editing or override justification.`
      : `Warnings found: ${parts.join(', ')} claim(s) flagged for review.`;
  }

  return {
    passed,
    blocked,
    summary,
    flags,
    checkedAt: new Date().toISOString(),
  };
}
