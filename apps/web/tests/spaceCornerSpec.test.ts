import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets.ts';
import { deriveSpaceCornerSpec } from '../src/lib/spaceCornerSpec.ts';

describe('deriveSpaceCornerSpec', () => {
  test('derives FINN button, badge, input, and card specs from preset tokens and assets', () => {
    const spec = deriveSpaceCornerSpec(SAMPLE_BRAND_PROFILES['existing-brand']);

    assert.equal(spec.defaultCanvasMode, 'light');
    assert.equal(spec.surface.primaryHex, '#0072EA');
    assert.equal(spec.surface.primaryPressedHex, '#0167D4');
    assert.equal(spec.surface.canvasHex, '#FAFAFA');
    assert.equal(spec.surface.cardHex, '#FFFFFF');

    assert.equal(spec.spacingScale.length, 4);
    assert.equal(spec.buttons.primary.label, 'Auto konfigurieren');
    assert.equal(spec.buttons.primary.heightPx, 48);
    assert.equal(spec.buttons.primary.paddingX, 24);
    assert.equal(spec.buttons.primary.radius, '4px');
    assert.notEqual(spec.buttons.secondary.label.toLowerCase(), 'konfigurieren');
    assert.equal(spec.buttons.secondary.label, 'Entdecken');

    assert.equal(spec.buttons.compact.label, 'Approve swap');
    assert.equal(spec.buttons.compact.heightPx, 28);
    assert.equal(spec.buttons.compact.radius, '4px');

    assert.equal(spec.badges.radius, '2px');
    assert.equal(spec.badges.items.every((b) => b.extracted), true);
    assert.equal(spec.card.radius, '8px');
    assert.match(spec.elevationNote, /Flat 0px/i);
  });

  test('synthesizes 4-step spacing scale and preserves dark canvas for scattered preset', () => {
    const spec = deriveSpaceCornerSpec(SAMPLE_BRAND_PROFILES['scattered-assets']);

    assert.equal(spec.defaultCanvasMode, 'dark');
    assert.equal(spec.surface.primaryHex, '#3B82F6');
    assert.equal(spec.spacingScale.length, 4);
    assert.equal(spec.buttons.primary.label, 'Start free trial');
    assert.equal(spec.buttons.primary.heightPx, 40);
    assert.equal(spec.buttons.primary.radius, '10px');
    assert.equal(spec.card.radius, '14px');
  });

  test('handles pill control radius and explicit card-radius token cleanly', () => {
    const base = SAMPLE_BRAND_PROFILES['intent-starter'];
    const pillProfile = {
      ...base,
      master: {
        ...base.master,
        spacing: [
          { token: 'base-unit', value: '4px', usage: 'Grid step' },
          { token: 'control-radius', value: '9999px', usage: 'Pill buttons' },
          { token: 'card-radius', value: '16px', usage: 'Cards' },
        ],
      },
    };

    const spec = deriveSpaceCornerSpec(pillProfile);
    assert.equal(spec.buttons.primary.radius, '999px');
    assert.equal(spec.radiusRoles.find((r) => r.id === 'button')?.label, 'full');
    assert.equal(spec.card.radius, '16px');
    assert.equal(spec.badges.radius, '999px');
  });
});
