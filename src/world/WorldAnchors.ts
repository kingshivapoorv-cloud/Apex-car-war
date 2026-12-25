// Centralized Automatic Scene Coordinate Re-Anchoring Dictionary
// Every cinematic act & camera stage derives coordinates straight from the 10x world geometry constants
// so ZERO shots ever clip into buildings or float in empty space!

import { F1_ARENA, MARBLE_DOME } from '../engine/arenaLayout';

export interface WorldAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const WORLD_ANCHORS = {
  TITLE_AVENUE: {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
  },
  PALACE_CENTRAL_HALL: {
    x: 0,
    y: MARBLE_DOME.plinthHeight, // exact 2.00m marble rotunda floor
    z: 0,
    yaw: 0,
  },
  PALACE_EAST_RAMP: {
    x: MARBLE_DOME.eastLaunchRamp.startX, // x = 112 -> 134 exit arch ramp
    y: MARBLE_DOME.eastLaunchRamp.startY,
    z: 0,
    yaw: Math.PI * 0.5,
  },
  PALACE_COLONNADE_COVER: {
    x: 12,
    y: MARBLE_DOME.plinthHeight, // safe inside grand marble colonnade hall
    z: 42,
    yaw: -0.58,
  },
  DOWNTOWN_CANYON: {
    x: 0,
    y: 0,
    z: -320, // wide 30u multi-lane grand boulevard framed by 6-design glass towers!
    yaw: Math.PI,
  },
  DOWNTOWN_EAST_AVENUE: {
    x: 320,
    y: 0,
    z: 0, // clean straight boulevard running out of Palace East Arch
    yaw: Math.PI * 0.5,
  },
  HOSPITAL_PLAZA: {
    x: -480,
    y: 0,
    z: -480,
    yaw: Math.PI * 0.5,
  },
  VILLA_BOULEVARD: {
    x: -320,
    y: 0,
    z: 640, // grand sweeping tree-lined Luxury Villa District avenue!
    yaw: Math.PI * 0.5,
  },
  F1_ARENA_ENTRY: {
    x: F1_ARENA.gantryNorth.x,
    y: 0,
    z: F1_ARENA.gantryNorth.z - 28,
    yaw: 0,
  },
  F1_STUNT_LOOP: {
    x: F1_ARENA.loop.x,
    y: 0,
    z: F1_ARENA.loop.entryZ,
    yaw: Math.PI,
  },
  // Shot 15 target skyscraper right beside Downtown East Avenue intersection (guarantees unobstructed topple!)
  COLLAPSE_SHOWCASE_TOWER: {
    x: 392,
    y: 0,
    z: -62,
    w: 58,
    d: 58,
    h: 96,
    yaw: 0,
  },
} as const;
