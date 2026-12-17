// Desenho da maquininha (estilo Point Pro 3, amarela) com uma seta verde
// animada apontando para o botão verde. Usado na tela de espera do totem.
const KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["0", ".", "MENU"],
];

function CardMachineIllustration({ className = "" }) {
  return (
    <svg
      viewBox="0 0 640 800"
      className={className}
      role="img"
      aria-label="Maquininha amarela com uma seta verde apontando para o botão verde"
    >
      {/* Corpo */}
      <rect x="50" y="20" width="320" height="760" rx="44" fill="#FFE600" stroke="#D9C200" strokeWidth="6" />
      <rect x="95" y="20" width="230" height="34" rx="10" fill="#F2D900" />

      {/* Tela */}
      <rect x="78" y="70" width="264" height="340" rx="18" fill="#2B2B2B" />
      <rect x="92" y="84" width="236" height="312" rx="10" fill="#FFFFFF" />
      <rect x="92" y="84" width="236" height="26" rx="10" fill="#FFE600" />
      <text x="210" y="160" textAnchor="middle" fontSize="20" fontWeight="700" fill="#333">
        Aproxime, insira ou
      </text>
      <text x="210" y="186" textAnchor="middle" fontSize="20" fontWeight="700" fill="#333">
        passe o cartão
      </text>
      {/* cartão + maquininha no visor */}
      <rect x="170" y="220" width="80" height="120" rx="12" fill="#FFF3A0" stroke="#C9B400" strokeWidth="4" />
      <rect x="182" y="234" width="56" height="44" rx="6" fill="#FFFFFF" stroke="#C9B400" strokeWidth="3" />

      {/* Teclado numérico */}
      {KEYS.map((row, r) =>
        row.map((label, c) => (
          <g key={`${r}-${c}`}>
            <rect
              x={82 + c * 70}
              y={440 + r * 76}
              width="60"
              height="56"
              rx="12"
              fill="#2B2B2B"
            />
            <text
              x={112 + c * 70}
              y={476 + r * 76}
              textAnchor="middle"
              fontSize={label.length > 2 ? 16 : 26}
              fontWeight="800"
              fill="#FFFFFF"
            >
              {label}
            </text>
          </g>
        )),
      )}

      {/* Coluna da direita: vermelho, amarelo, VERDE */}
      <rect x="296" y="440" width="58" height="56" rx="12" fill="#E53935" />
      <text x="325" y="478" textAnchor="middle" fontSize="28" fontWeight="900" fill="#fff">✕</text>
      <rect x="296" y="516" width="58" height="56" rx="12" fill="#F9A825" />
      <text x="325" y="553" textAnchor="middle" fontSize="28" fontWeight="900" fill="#fff">‹</text>
      <g>
        <rect x="290" y="586" width="70" height="138" rx="14" fill="#16A34A" stroke="#0B7A34" strokeWidth="6">
          <animate attributeName="fill" values="#16A34A;#4ADE80;#16A34A" dur="1.2s" repeatCount="indefinite" />
        </rect>
        <circle cx="325" cy="655" r="14" fill="none" stroke="#fff" strokeWidth="5" />
      </g>

      {/* Seta verde apontando para o botão verde */}
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values="0 0; -22 0; 0 0"
          dur="1s"
          repeatCount="indefinite"
        />
        <text x="510" y="590" textAnchor="middle" fontSize="54" fontWeight="900" fill="#16A34A">
          AQUI
        </text>
        <path
          d="M620 630 H440 V600 L375 655 L440 710 V680 H620 Z"
          fill="#16A34A"
          stroke="#0B7A34"
          strokeWidth="6"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export default CardMachineIllustration;
