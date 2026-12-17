// Foto da maquininha (Point Pro 3) com uma seta verde animada apontando para
// o botão verde. Usado na tela de espera do totem.
// A foto fica em public/pointpro3.png (181 x 369); o botão verde fica em x 121–144, y 310–336.
function CardMachineIllustration({ className = "" }) {
  return (
    <svg
      viewBox="0 0 350 380"
      className={className}
      role="img"
      aria-label="Maquininha com uma seta verde apontando para o botão verde"
    >
      <image href="/pointpro3.png" x="0" y="0" width="181" height="369" />

      {/* Contorno piscando no botão verde */}
      <rect x="117" y="306" width="31" height="34" rx="7" fill="none" stroke="#16A34A" strokeWidth="4">
        <animate attributeName="opacity" values="1;0.2;1" dur="1s" repeatCount="indefinite" />
      </rect>

      {/* Seta verde apontando para o botão verde */}
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values="0 0; -12 0; 0 0"
          dur="1s"
          repeatCount="indefinite"
        />
        <text x="270" y="276" textAnchor="middle" fontSize="38" fontWeight="900" fill="#16A34A">
          AQUI
        </text>
        <path
          d="M346 308 H204 V288 L151 323 L204 358 V338 H346 Z"
          fill="#16A34A"
          stroke="#0B7A34"
          strokeWidth="4"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export default CardMachineIllustration;
