import type {
  CaptionsAndCopyOutput,
  StoryboardOutput,
} from '../types/pipeline.js';

export function formatVideoPromptsMarkdown(storyboard: StoryboardOutput): string {
  const lines: string[] = [];

  lines.push(`# Image-to-Video Prompt Pack: ${storyboard.product.title}`);
  lines.push('');
  lines.push(`- **Generated:** ${storyboard.generatedAt} (\`${storyboard.generatorMode}\`)`);
  lines.push(`- **Format:** \`${storyboard.effectiveConfig.nicheFormat}\` | **Visual Style:** \`${storyboard.effectiveConfig.visualStyle}\``);
  lines.push(`- **Aspect Ratio:** \`${storyboard.effectiveConfig.aspectRatio}\` | **Total Length:** ~${storyboard.totalDurationSec}s`);
  lines.push(`- **Price:** ${storyboard.product.price}`);
  if (storyboard.product.shopeeUrl) {
    lines.push(`- **Shopee URL:** ${storyboard.product.shopeeUrl}`);
  }
  lines.push('');

  if (storyboard.compliance.minorsGuardrailApplied) {
    lines.push('> **COMPLIANCE GUARDRAIL ACTIVE (Contains Minors / Kids Product):**');
    lines.push('> Realistic AI human/child model prompts are automatically disabled to comply with Shopee Video AI UGC policy. All prompts below use compliant flat-lay, mannequin, macro, or motion-graphic framing.');
    lines.push('');
  }

  if (storyboard.compliance.policyWarnings.length > 0) {
    lines.push('> **Policy Warnings to Review Before Publishing:**');
    for (const w of storyboard.compliance.policyWarnings) {
      lines.push(`> - ${w}`);
    }
    lines.push('');
  }

  lines.push('## Attached Reference Photos (Upload These to Google Flow / Veo / Kling)');
  if (storyboard.product.referenceImages.length === 0) {
    lines.push('- *(No reference photos attached yet — upload your seller front/back/fabric close-up photos as image anchors when pasting into Google Flow / Veo / Kling.)*');
  } else {
    for (const img of storyboard.product.referenceImages) {
      lines.push(`- **${img.role}**: \`${img.path}\` (${img.label})`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const scene of storyboard.scenes) {
    lines.push(
      `## Scene ${scene.sceneNumber} (${scene.startSec}s–${scene.endSec}s) — \`${scene.segmentType}\``
    );
    lines.push('');
    lines.push(`- **Camera Move:** ${scene.cameraMove}`);
    lines.push(`- **On-Screen Text:** ${scene.onScreenText}`);
    lines.push(`- **Voiceover (${storyboard.effectiveConfig.language}):** "${scene.voiceoverLine}"`);
    lines.push(`- **Reference Image Anchor:** ${scene.referenceImageHints.join(', ')}`);
    lines.push('');
    lines.push('**Copy-Paste Prompt (Google Flow / Veo / Kling):**');
    lines.push('```text');
    lines.push(scene.imageToVideoPrompt);
    lines.push('```');
    lines.push('');
    lines.push('**Negative Prompt (Avoid Morphing / Policy Violations):**');
    lines.push('```text');
    lines.push(scene.negativePrompt);
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n');
}

export function formatCaptionsMarkdown(captions: CaptionsAndCopyOutput): string {
  const lines: string[] = [];

  lines.push(`# Captions, Hashtags & Compliance Pack: ${captions.productTitle}`);
  lines.push('');
  lines.push(`- **Language:** \`${captions.language}\``);
  lines.push(
    `- **Kids / Minors Guardrail:** ${captions.complianceReport.minorsGuardrailApplied ? 'ENABLED (No AI Minors)' : 'Standard Adult / Product Mode'}`
  );
  lines.push('');

  if (captions.complianceReport.overridesApplied.length > 0) {
    lines.push('## Automatic Compliance Adjustments');
    for (const o of captions.complianceReport.overridesApplied) {
      lines.push(`- ${o}`);
    }
    lines.push('');
  }

  if (captions.complianceReport.policyWarnings.length > 0) {
    lines.push('## Affiliate Policy Warnings');
    for (const w of captions.complianceReport.policyWarnings) {
      lines.push(`- ⚠️ ${w}`);
    }
    lines.push('');
  }

  for (const block of captions.platforms) {
    lines.push('---');
    lines.push('');
    lines.push(`## ${block.platformLabel}`);
    lines.push('');
    lines.push(`**Hook / Video Title:** ${block.hookTitle}`);
    lines.push('');
    lines.push('**Caption (Ready to Copy & Paste):**');
    lines.push('```text');
    lines.push(block.caption);
    lines.push('');
    lines.push(block.hashtags.join(' '));
    lines.push('```');
    lines.push('');
    lines.push('**Pinned Comment:**');
    lines.push('```text');
    lines.push(block.pinnedComment);
    lines.push('```');
    lines.push('');
    lines.push(`**Primary CTA:** ${block.ctaLine}`);
    if (block.complianceNotes.length > 0) {
      lines.push('');
      lines.push('**Platform Safety Notes:**');
      for (const note of block.complianceNotes) {
        lines.push(`- ${note}`);
      }
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push('## Shopee Video AI-Disclosure Checklist');
  lines.push('');
  for (const item of captions.shopeeAiDisclosureChecklist) {
    lines.push(`- ${item}`);
  }
  lines.push('');

  return lines.join('\n');
}
