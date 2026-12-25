import type { BusinessId, BusinessProfile, Platform, Tone } from '../types';
import { apexRoofing } from './apexRoofing';
import { copperSkillet } from './copperSkillet';
import { lakeviewDental } from './lakeviewDental';

export const BUSINESSES: BusinessProfile[] = [apexRoofing, lakeviewDental, copperSkillet];

export function getProfile(id: BusinessId): BusinessProfile {
  return BUSINESSES.find((b) => b.id === id) ?? BUSINESSES[0];
}

export const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'yelp', label: 'Yelp' },
  { id: 'facebook', label: 'Facebook' },
];

export const platformLabel = (p: Platform) => PLATFORMS.find((x) => x.id === p)!.label;

export const TONES: { id: Tone; label: string }[] = [
  { id: 'professional', label: 'Professional' },
  { id: 'warm', label: 'Warm & friendly' },
  { id: 'direct', label: 'Direct & apologetic' },
  { id: 'casual', label: 'Casual & local' },
];

export const toneLabel = (t: Tone) => TONES.find((x) => x.id === t)!.label;
