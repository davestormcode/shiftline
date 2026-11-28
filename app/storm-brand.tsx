import Image from "next/image";

type StormBrandProps = {
  className?: string;
};

export default function StormBrand({ className = "" }: StormBrandProps) {
  return (
    <span className={`storm-brand ${className}`.trim()} role="img" aria-label="STORM GIFF">
      <Image
        className="storm-brand-logo"
        src="/storm-logo.svg"
        alt=""
        width={544}
        height={127}
      />
      <span className="storm-brand-rule" aria-hidden="true" />
      <span className="storm-brand-product" aria-hidden="true">GIFF</span>
    </span>
  );
}
