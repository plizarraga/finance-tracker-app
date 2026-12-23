type Props = { label: string | undefined; period: string };

export const NoMatches = ({ label, period }: Props) => (
  <p role="status" className="mt-7 px-2 text-secondary-foreground wrap-anywhere">
    Nada coincide{label && ` con «${label}»`} en {period}.
  </p>
);
