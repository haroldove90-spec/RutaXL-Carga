import React from 'react';
import { TruckVisualType } from '../types';

interface TruckIllustrationProps {
  type: TruckVisualType;
  selected?: boolean;
  className?: string;
}

export const TruckIllustration: React.FC<TruckIllustrationProps> = ({
  type,
  selected = false,
  className = 'w-full h-14',
}) => {
  const bodyFill = selected ? '#86EFAC' : '#94A3B8';
  const cabFill = selected ? '#4ADE80' : '#7C8BA1';
  const accentFill = selected ? '#22C55E' : '#475569';
  const windowFill = '#181C26';
  const wheelOuter = selected ? '#166534' : '#334155';
  const wheelRim = selected ? '#BBF7D0' : '#94A3B8';

  if (type === 'rabon') {
    return (
      <svg viewBox="0 0 180 64" fill="none" className={className} aria-hidden="true">
        {/* Caja seca compacta */}
        <rect x="26" y="14" width="84" height="32" rx="3" fill={bodyFill} />
        <rect x="26" y="42" width="84" height="4" fill={accentFill} />
        {/* Cabina */}
        <path
          d="M113 22 H134 C138 22 141 25 143 29 L148 37 V46 H113 V22 Z"
          fill={cabFill}
        />
        <path d="M120 26 H133 L139 34 H120 V26 Z" fill={windowFill} />
        {/* Chasis */}
        <rect x="22" y="46" width="128" height="4" rx="1.5" fill={accentFill} />
        {/* 2 Ejes */}
        <circle cx="54" cy="51" r="7.5" fill={wheelOuter} />
        <circle cx="54" cy="51" r="3" fill={wheelRim} />
        <circle cx="132" cy="51" r="7.5" fill={wheelOuter} />
        <circle cx="132" cy="51" r="3" fill={wheelRim} />
      </svg>
    );
  }

  if (type === 'torton') {
    return (
      <svg viewBox="0 0 180 64" fill="none" className={className} aria-hidden="true">
        {/* Caja Torton rígido */}
        <rect x="14" y="12" width="104" height="34" rx="3" fill={bodyFill} />
        <rect x="14" y="42" width="104" height="4" fill={accentFill} />
        {/* Cabina */}
        <path
          d="M121 20 H144 C148 20 151 23 153 27 L159 37 V46 H121 V20 Z"
          fill={cabFill}
        />
        <path d="M128 24 H143 L149 33 H128 V24 Z" fill={windowFill} />
        {/* Chasis */}
        <rect x="12" y="46" width="149" height="4" rx="1.5" fill={accentFill} />
        {/* 3 Ejes (Tandem trasero + delantero) */}
        <circle cx="38" cy="51" r="7" fill={wheelOuter} />
        <circle cx="38" cy="51" r="2.8" fill={wheelRim} />
        <circle cx="56" cy="51" r="7" fill={wheelOuter} />
        <circle cx="56" cy="51" r="2.8" fill={wheelRim} />
        <circle cx="142" cy="51" r="7" fill={wheelOuter} />
        <circle cx="142" cy="51" r="2.8" fill={wheelRim} />
      </svg>
    );
  }

  if (type === 'full') {
    return (
      <svg viewBox="0 0 220 64" fill="none" className={className} aria-hidden="true">
        {/* Segundo remolque 40' */}
        <rect x="4" y="13" width="74" height="32" rx="2.5" fill={bodyFill} />
        {/* Dolly acoplamiento */}
        <rect x="78" y="40" width="10" height="4" fill={accentFill} />
        {/* Primer remolque 40' */}
        <rect x="86" y="13" width="74" height="32" rx="2.5" fill={bodyFill} />
        {/* Tractocamión */}
        <path
          d="M163 18 H186 C191 18 195 21 197 26 L205 34 H212 V46 H163 V18 Z"
          fill={cabFill}
        />
        <path d="M174 22 H188 L194 31 H174 V22 Z" fill={windowFill} />
        <rect x="160" y="45" width="54" height="3.5" rx="1" fill={accentFill} />
        {/* 9 Ejes representados */}
        {[16, 29, 64, 96, 109, 148, 161, 174, 198].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="51" r="5.5" fill={wheelOuter} />
            <circle cx={cx} cy="51" r="2.2" fill={wheelRim} />
          </g>
        ))}
      </svg>
    );
  }

  // Tráiler Sencillo 53' (T3-S2)
  return (
    <svg viewBox="0 0 200 64" fill="none" className={className} aria-hidden="true">
      {/* Caja seca 53 pies */}
      <rect x="10" y="12" width="124" height="33" rx="3" fill={bodyFill} />
      <rect x="10" y="41" width="124" height="4" fill={accentFill} />
      {/* Quinta rueda / espacio */}
      <rect x="134" y="42" width="10" height="4" fill={accentFill} />
      {/* Tractocamión trompudo */}
      <path
        d="M140 16 H162 C166 16 170 20 172 25 L178 32 H188 C190 32 191 34 191 36 V46 H140 V16 Z"
        fill={cabFill}
      />
      <path d="M152 21 H166 L172 30 H152 V21 Z" fill={windowFill} />
      {/* Escape vertical */}
      <rect x="138" y="14" width="2.5" height="22" rx="1" fill={accentFill} />
      {/* 5 Ejes (Tandem remolque + Tandem tracto + Dirección) */}
      {[26, 42, 136, 152, 180].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="51" r="6.5" fill={wheelOuter} />
          <circle cx={cx} cy="51" r="2.6" fill={wheelRim} />
        </g>
      ))}
    </svg>
  );
};
