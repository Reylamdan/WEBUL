import Image from "next/image";
import Link from "next/link";
import { SmartLink } from "@/components/smart-link";
import { SOCIAL_PLATFORMS, type FooterConfig, type FooterContactLine, type FooterLink } from "@/lib/cms-footer-types";

// Tampilan footer murni (tanpa pengambilan data), dipakai oleh footer website dan oleh pratinjau di
// halaman admin Footer, sehingga yang terlihat di admin = yang terlihat pengunjung.

const isExternal = (href: string) => !(href.startsWith("/") && !href.startsWith("//"));

function FooterAnchor({ link }: { link: FooterLink }) {
  const external = isExternal(link.href);
  return (
    <SmartLink
      href={link.href}
      {...(link.newTab || (external && /^https?:/i.test(link.href)) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {link.label}
    </SmartLink>
  );
}

// Nomor WhatsApp: angka saja; awalan 0 dianggap nomor Indonesia (62).
function whatsappUrl(value: string): string {
  const digits = value.replace(/\D/g, "");
  const international = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${international}`;
}

function phoneUrl(value: string): string {
  return `tel:${value.trim().startsWith("+") ? "+" : ""}${value.replace(/\D/g, "")}`;
}

function ContactValue({ line }: { line: FooterContactLine }) {
  if (line.type === "email") return <a href={`mailto:${line.value}`}>{line.value}</a>;
  if (line.type === "phone") return <a href={phoneUrl(line.value)}>{line.value}</a>;
  if (line.type === "whatsapp") {
    return (
      <a href={whatsappUrl(line.value)} rel="noopener noreferrer" target="_blank">
        {line.value}
      </a>
    );
  }
  return <>{line.value}</>;
}

export function FooterView({ config, className = "" }: { config: FooterConfig; className?: string }) {
  const columns = config.columns.filter((column) => column.title);
  const contactLines = config.contact.lines.filter((line) => line.value);
  const socials = config.social.filter((item) => item.url);
  const sideCount = columns.length + (contactLines.length > 0 ? 1 : 0);
  // Tiga kolom samping = proporsi footer asli; selain itu dibagi rata.
  const grid = sideCount === 3 ? "1.25fr .8fr 1.15fr 1fr" : `1.25fr ${Array.from({ length: Math.max(sideCount, 1) }, () => "1fr").join(" ")}`;
  const bottomLinks = config.bottom.links.filter((link) => link.label && link.href);

  return (
    <footer className={`site-footer ${className}`} id="footer">
      <div className="footer-main content-wrap" style={{ ["--footer-grid" as string]: grid }}>
        <div className="footer-about">
          <Link aria-label="Universitas LIA, Beranda" className="brand footer-brand" href="/">
            <Image alt="Universitas LIA" className="brand-logo" height={41} src="/Logo-Universitas-LIA-scaled.png" width={180} />
          </Link>
          {config.about.text && <p>{config.about.text}</p>}
          {socials.length > 0 && (
            <div className="social-links">
              {socials.map((item) => {
                const platform = SOCIAL_PLATFORMS.find((entry) => entry.id === item.platform);
                return (
                  <a aria-label={platform?.label ?? item.platform} href={item.url} key={item.platform} rel="noopener noreferrer" target="_blank">
                    {platform?.glyph ?? item.platform}
                  </a>
                );
              })}
            </div>
          )}
        </div>
        {columns.map((column, index) => (
          <div className="footer-column" key={`${column.title}:${index}`}>
            <h3>{column.title}</h3>
            {column.links
              .filter((link) => link.label && link.href)
              .map((link, linkIndex) => (
                <FooterAnchor key={`${link.href}:${linkIndex}`} link={link} />
              ))}
          </div>
        ))}
        {contactLines.length > 0 && (
          <div className="footer-column footer-contact">
            {config.contact.title && <h3>{config.contact.title}</h3>}
            {contactLines.map((line, index) => (
              <p key={`${line.label}:${index}`}>
                {line.label}: <ContactValue line={line} />
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="footer-bottom content-wrap">
        <small>{config.bottom.copyright}</small>
        {bottomLinks.length > 0 && (
          <div>
            {bottomLinks.map((link, index) => (
              <FooterAnchor key={`${link.href}:${index}`} link={link} />
            ))}
          </div>
        )}
      </div>
    </footer>
  );
}
