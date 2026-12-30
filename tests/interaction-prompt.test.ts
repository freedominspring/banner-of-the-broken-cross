import { describe, expect, it } from 'vitest';
import { interactionPromptText } from '../src/game/ui/interaction-prompt';

describe('authoritative Valor prices in the gameplay HUD', () => {
  it.each([750, 1000, 1250, 1500, 2000, 2500, 7000])('always labels a %i Valor door', cost => {
    expect(interactionPromptText('Open The Theological Stacks', cost)).toBe(`Open The Theological Stacks · ${cost} Valor`);
  });
  it('labels a sealed door before its Catalogue Slip prerequisite is met', () => {
    expect(interactionPromptText('Ember-Rain Hollow — sealed. Deliver the Catalogue Slip', 2000)).toContain('2000 Valor');
  });
  it('does not duplicate an explicit price or remove affordability/prerequisites', () => {
    const text = 'Open Gallery · 1000 Valor · need 900 more';
    expect(interactionPromptText(text, 1000)).toBe(text);
    expect(interactionPromptText('Open Gallery · 1,000 Valor', 1000)).toBe('Open Gallery · 1,000 Valor');
  });
  it('does not mistake a different price or an effect description for the price', () => {
    expect(interactionPromptText('Relight Eastern Lamp: +8% Valor', 3000)).toBe('Relight Eastern Lamp: +8% Valor · 3000 Valor');
    expect(interactionPromptText('Open Door · 1750 Valor', 750)).toContain(' · 750 Valor');
  });
  it('leaves free interactions unchanged', () => {
    expect(interactionPromptText('Take Catalogue Slip', 0)).toBe('Take Catalogue Slip');
    expect(interactionPromptText('Invalid', NaN)).toBe('Invalid');
  });
});
