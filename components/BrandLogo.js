import Image from 'next/image';

export default function BrandLogo({ className = '', alt = '' }) {
  return (
    <Image
      src="/logo.svg"
      alt={alt}
      width={48}
      height={48}
      className={`object-contain ${className}`}
    />
  );
}
