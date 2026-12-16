/**
 * Shows the whole photo (no crop, so small partner photos aren't blown up) over a blurred
 * copy of itself that fills the box. Parent must be `relative` with a fixed size/aspect.
 */
export function FitPhoto({
  src,
  alt,
  className = "",
  loading,
}: {
  src: string | undefined;
  alt: string;
  className?: string;
  loading?: "lazy";
}) {
  return (
    <>
      <img
        src={src}
        alt=""
        aria-hidden
        loading={loading}
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-2xl"
      />
      <img
        src={src}
        alt={alt}
        loading={loading}
        className={`relative h-full w-full object-contain ${className}`}
      />
    </>
  );
}
