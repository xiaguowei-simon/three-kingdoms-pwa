import React from 'react';
import { FACTION_META, getHero } from '@/data/heroes/heroes';
import { IDENTITY_INFO } from '@/data/identities/identities';
import { CardCategory, Faction, HeroId, Identity } from '@/types/game';
import { Flame, Shield, Sparkles, Sword, Zap, Heart, Wine, ScrollText, Clock, Compass } from 'lucide-react';

/**
 * Original ink-wash Three Kingdoms tabletop hero landscape & battlements SVG
 * (Zero copyrighted assets — 100% original procedural vector artwork)
 */
export const HomeHeroArtwork: React.FC = () => (
  <svg
    viewBox="0 0 640 240"
    style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 18 }}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="skyInk" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1E1915" />
        <stop offset="65%" stopColor="#2A221B" />
        <stop offset="100%" stopColor="#14110E" />
      </linearGradient>
      <linearGradient id="bronzeLine" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#C89D54" stopOpacity="0.1" />
        <stop offset="50%" stopColor="#E2BC76" stopOpacity="0.7" />
        <stop offset="100%" stopColor="#C89D54" stopOpacity="0.1" />
      </linearGradient>
      <radialGradient id="moonGlow" cx="50%" cy="38%" r="36%">
        <stop offset="0%" stopColor="#F1E9D8" stopOpacity="0.22" />
        <stop offset="60%" stopColor="#C89D54" stopOpacity="0.06" />
        <stop offset="100%" stopColor="#14110E" stopOpacity="0" />
      </radialGradient>
    </defs>

    <rect width="640" height="240" fill="url(#skyInk)" />
    <rect width="640" height="240" fill="url(#moonGlow)" />

    {/* Distant ink-wash mountains */}
    <path
      d="M0 170 Q90 112 175 148 T360 128 T530 144 L640 120 L640 240 L0 240 Z"
      fill="#1A1511"
      opacity="0.88"
    />
    <path
      d="M0 192 Q130 142 250 176 T480 156 L640 178 L640 240 L0 240 Z"
      fill="#15110E"
    />

    {/* Ancient city battlements silhouette */}
    <path
      d="M32 204 L32 162 L46 162 L46 170 L60 170 L60 162 L74 162 L74 170 L88 170 L88 162 L106 162 L106 204 Z"
      fill="#221C16"
      stroke="#C89D54"
      strokeOpacity="0.26"
      strokeWidth="1"
    />
    <path
      d="M526 204 L526 166 L542 166 L542 174 L556 174 L556 166 L572 166 L572 174 L586 174 L586 166 L604 166 L604 204 Z"
      fill="#221C16"
      stroke="#C89D54"
      strokeOpacity="0.26"
      strokeWidth="1"
    />

    {/* Battle banners */}
    <line x1="126" y1="128" x2="126" y2="202" stroke="#C89D54" strokeWidth="1.5" opacity="0.55" />
    <path d="M126 130 L158 138 L126 152 Z" fill="#9C352C" opacity="0.8" />
    <line x1="510" y1="132" x2="510" y2="202" stroke="#C89D54" strokeWidth="1.5" opacity="0.55" />
    <path d="M510 134 L478 142 L510 156 Z" fill="#2D4F7C" opacity="0.8" />

    {/* Centerpiece Bronze Bagua Compass Emblem (Signature Element) */}
    <g transform="translate(320, 114)">
      <circle r="76" fill="none" stroke="#C89D54" strokeOpacity="0.22" strokeWidth="1" />
      <circle r="62" fill="none" stroke="#C89D54" strokeOpacity="0.38" strokeWidth="1.2" strokeDasharray="4 4" />
      <polygon
        points="0,-54 38,-38 54,0 38,38 0,54 -38,38 -54,0 -38,-38"
        fill="#191410"
        fillOpacity="0.82"
        stroke="#C89D54"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />
      {/* Cinnabar Imperial Stamp */}
      <rect
        x="-30"
        y="-30"
        width="60"
        height="60"
        rx="8"
        fill="#A63229"
        stroke="#E2BC76"
        strokeWidth="1.5"
      />
      <rect
        x="-25"
        y="-25"
        width="50"
        height="50"
        rx="5"
        fill="none"
        stroke="#F1E9D8"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <text
        x="0"
        y="12"
        textAnchor="middle"
        fill="#F1E9D8"
        fontFamily="'Noto Serif SC','Songti SC','SimSun',serif"
        fontSize="34"
        fontWeight="700"
      >
        逐鹿
      </text>
    </g>

    {/* Four Faction Corner Medallions */}
    {[
      { x: 186, y: 114, ch: '魏', color: '#2D4F7C' },
      { x: 236, y: 66, ch: '蜀', color: '#2A5B44' },
      { x: 404, y: 66, ch: '吴', color: '#9C352C' },
      { x: 454, y: 114, ch: '群', color: '#6E5649' },
    ].map((f) => (
      <g key={f.ch} transform={`translate(${f.x}, ${f.y})`}>
        <circle r="17" fill={f.color} fillOpacity="0.85" stroke="#C89D54" strokeOpacity="0.6" strokeWidth="1" />
        <text
          x="0"
          y="6"
          textAnchor="middle"
          fill="#F1E9D8"
          fontFamily="'Noto Serif SC','Songti SC',serif"
          fontSize="14"
          fontWeight="700"
        >
          {f.ch}
        </text>
      </g>
    ))}

    {/* Mist & bronze horizon line */}
    <line x1="24" y1="212" x2="616" y2="212" stroke="url(#bronzeLine)" strokeWidth="1" />
  </svg>
);

/** Original heraldic medallion portrait for every hero */
export const HeroEmblem: React.FC<{
  heroId: HeroId;
  size?: number;
  dead?: boolean;
}> = ({ heroId, size = 44, dead = false }) => {
  const hero = getHero(heroId);
  const f = FACTION_META[hero.faction];

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.24),
        background: dead
          ? '#24201C'
          : `linear-gradient(150deg, ${f.color} 0%, #171310 100%)`,
        border: `1.5px solid ${dead ? 'rgba(160,150,140,0.25)' : 'rgba(200,157,84,0.58)'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        flexShrink: 0,
        filter: dead ? 'grayscale(0.9) opacity(0.65)' : undefined,
      }}
    >
      <span
        className="serif"
        style={{
          fontSize: Math.round(size * 0.48),
          fontWeight: 700,
          color: '#F2ECE1',
          lineHeight: 1,
        }}
      >
        {hero.monogram}
      </span>
      <span
        style={{
          position: 'absolute',
          right: -3,
          bottom: -3,
          width: Math.max(15, Math.round(size * 0.34)),
          height: Math.max(15, Math.round(size * 0.34)),
          borderRadius: '50%',
          background: f.color,
          border: '1px solid rgba(241,233,216,0.5)',
          color: '#F2ECE1',
          fontSize: Math.max(9, Math.round(size * 0.21)),
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {f.name}
      </span>
    </div>
  );
};

/** Identity seal badge — strictly hides unknown identity behind neutral ink seal */
export const IdentityBadge: React.FC<{
  identity: Identity | null;
  compact?: boolean;
}> = ({ identity, compact = false }) => {
  if (!identity) {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: compact ? '1px 5px' : '2px 8px',
          borderRadius: 6,
          background: 'rgba(78, 70, 63, 0.55)',
          border: '1px solid rgba(200, 157, 84, 0.22)',
          color: '#B1A695',
          fontSize: compact ? 11 : 12,
          fontWeight: 600,
        }}
      >
        {compact ? '？' : '身份未明'}
      </span>
    );
  }

  const info = IDENTITY_INFO[identity];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? '1px 6px' : '2px 9px',
        borderRadius: 6,
        background: `${info.color}2e`,
        border: `1px solid ${info.color}aa`,
        color: '#F4EDE0',
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
      }}
    >
      {compact ? info.shortName : info.name}
    </span>
  );
};

export const FactionPill: React.FC<{ faction: Faction }> = ({ faction }) => {
  const f = FACTION_META[faction];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '1px 7px',
        borderRadius: 5,
        background: f.bgTint,
        border: `1px solid ${f.color}`,
        color: f.lightColor,
        fontSize: 11,
        fontWeight: 700,
      }}
    >
      {f.name}
    </span>
  );
};

export const CardKeyIcon: React.FC<{
  cardKey: string;
  category: CardCategory;
  size?: number;
}> = ({ cardKey, category, size = 20 }) => {
  if (cardKey === 'fire_slash') return <Flame size={size} strokeWidth={2} color="#B93B32" />;
  if (cardKey === 'thunder_slash' || cardKey === 'lightning') return <Zap size={size} strokeWidth={2} color="#4A5D9E" />;
  if (cardKey === 'slash') return <Sword size={size} strokeWidth={2} color="#8E2820" />;
  if (cardKey === 'dodge') return <Shield size={size} strokeWidth={2} color="#2D5F7C" />;
  if (cardKey === 'peach' || cardKey === 'peach_garden') return <Heart size={size} strokeWidth={2} color="#B93B32" />;
  if (cardKey === 'wine') return <Wine size={size} strokeWidth={2} color="#6E3B5E" />;
  if (category === 'delayed_trick') return <Clock size={size} strokeWidth={2} color="#7D5224" />;
  if (category === 'trick') return <ScrollText size={size} strokeWidth={2} color="#5B4628" />;
  if (category === 'equip') {
    if (cardKey.includes('chitu') || cardKey.includes('dayuan') || cardKey.includes('zixing') || cardKey.includes('dilu') || cardKey.includes('jueying') || cardKey.includes('zhuahuang') || cardKey.includes('hualiu')) {
      return <Compass size={size} strokeWidth={2} color="#2A5B44" />;
    }
    if (cardKey === 'bagua' || cardKey === 'renwang_shield' || cardKey === 'vine_armor' || cardKey === 'silver_lion') {
      return <Shield size={size} strokeWidth={2} color="#344B6E" />;
    }
    return <Sparkles size={size} strokeWidth={2} color="#7C5620" />;
  }
  return <ScrollText size={size} strokeWidth={2} color="#5B4628" />;
};
