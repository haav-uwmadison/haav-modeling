import { cn } from "cn";

const PAGES = [["BOM", "/"], ["Process", "/process"]];

/** The title, the BOM / Process switch, and the line that says when the sheet was read. */
export default function PageHeader({ title, current, children }) {
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-2xl font-bold">{title}</h1>
        <nav aria-label="Page" className="inline-flex rounded-lg bg-muted p-0.5">
          {PAGES.map(([label, href]) => (
            <a key={href} href={href} aria-current={label === current ? "page" : undefined}
              className={cn("rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                label === current && "bg-background text-foreground shadow-sm")}>
              {label}
            </a>
          ))}
        </nav>
      </div>
      <p className="mt-0.5 text-muted-foreground">{children}</p>
    </div>
  );
}
