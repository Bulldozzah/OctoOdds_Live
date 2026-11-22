import { CheckCheck, Gauge, Radar, Calculator as CalcIcon } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TimelineContent } from "@/components/ui/timeline-animation";

/**
 * Pricing block adapted from the 21st.dev pricing-section: OctoOdds sells one
 * plan only (one month, one payment), so the monthly/yearly switch is gone and
 * the free tier is shown beside it for comparison. The paid card's button and
 * the checkout below it are supplied by the page.
 */
export interface PricingPlan {
  name: string;
  description: string;
  price: number;
  /** e.g. "one payment · no auto-renewal" */
  period: string;
  /** e.g. "Charged as ZMW 130.00 by mobile money" */
  note?: string | undefined;
  features: { text: string; icon: ReactNode }[];
  includes: string[];
}

const revealVariants = {
  visible: (i: number) => ({
    y: 0,
    opacity: 1,
    filter: "blur(0px)",
    transition: { delay: i * 0.25, duration: 0.5 },
  }),
  hidden: { filter: "blur(10px)", y: -20, opacity: 0 },
};

export const planIcons = {
  calculator: <CalcIcon size={20} />,
  scanner: <Radar size={20} />,
  edge: <Gauge size={20} />,
};

export default function PricingSection({
  title,
  highlight,
  subtitle,
  free,
  plan,
  action,
  children,
}: {
  title: string;
  highlight: string;
  subtitle: string;
  free: PricingPlan;
  plan: PricingPlan;
  /** The paid plan's button (or a status chip once the account has access). */
  action: ReactNode;
  /** Rendered under the cards — the checkout form. */
  children?: ReactNode;
}) {
  const pricingRef = useRef<HTMLDivElement>(null);

  return (
    <div
      className="relative mx-auto overflow-hidden rounded-md bg-muted/60 px-4 pb-8 pt-10"
      ref={pricingRef}
    >
      <div
        className="pointer-events-none absolute left-[10%] right-[10%] top-0 z-0 h-full w-[80%]"
        style={{
          backgroundImage: "radial-gradient(circle at center, var(--cta) 0%, transparent 70%)",
          opacity: 0.35,
          mixBlendMode: "multiply",
        }}
      />

      <div className="relative z-10 mx-auto mb-6 max-w-3xl text-center">
        <TimelineContent
          as="h2"
          animationNum={0}
          timelineRef={pricingRef}
          customVariants={revealVariants}
          className="mb-3 font-display text-3xl font-black uppercase italic tracking-tight text-foreground sm:text-4xl"
        >
          {title}{" "}
          <TimelineContent
            as="span"
            animationNum={1}
            timelineRef={pricingRef}
            customVariants={revealVariants}
            className="inline-block rounded-xl border border-dashed border-primary bg-cta/25 px-2 py-1"
          >
            {highlight}
          </TimelineContent>
        </TimelineContent>
        <TimelineContent
          as="p"
          animationNum={2}
          timelineRef={pricingRef}
          customVariants={revealVariants}
          className="mx-auto w-[85%] text-sm text-muted-foreground sm:w-[70%] sm:text-base"
        >
          {subtitle}
        </TimelineContent>
      </div>

      <div className="relative z-10 mx-auto grid max-w-4xl gap-4 py-4 md:grid-cols-2">
        {[free, plan].map((p, index) => {
          const popular = p === plan;
          return (
            <TimelineContent
              key={p.name}
              as="div"
              animationNum={3 + index}
              timelineRef={pricingRef}
              customVariants={revealVariants}
            >
              <Card
                className={`relative h-full border-border ${popular ? "bg-card ring-2 ring-cta" : "bg-card/80"}`}
              >
                <CardHeader className="text-left">
                  <div className="flex justify-between">
                    <h3 className="mb-2 text-2xl font-bold text-foreground">{p.name}</h3>
                    {popular && (
                      <span className="h-fit rounded-full bg-cta px-3 py-1 text-xs font-bold uppercase text-cta-foreground">
                        Only plan
                      </span>
                    )}
                  </div>
                  <p className="mb-3 text-sm text-muted-foreground">{p.description}</p>
                  <div className="flex items-baseline">
                    <span className="text-4xl font-black tabular-nums text-foreground">
                      ${p.price}
                    </span>
                    <span className="ml-1.5 text-sm text-muted-foreground">/ {p.period}</span>
                  </div>
                  {p.note && (
                    <p className="text-xs font-semibold text-muted-foreground">{p.note}</p>
                  )}
                </CardHeader>

                <CardContent className="pt-0">
                  {popular ? (
                    <div className="mb-5">{action}</div>
                  ) : (
                    <div className="mb-5 grid h-12 place-items-center rounded-xl border border-dashed text-sm font-semibold text-muted-foreground">
                      Included with every account
                    </div>
                  )}
                  <ul className="space-y-2 py-3 font-semibold">
                    {p.features.map((f) => (
                      <li key={f.text} className="flex items-center">
                        <span className="mr-3 mt-0.5 grid place-content-center text-primary">
                          {f.icon}
                        </span>
                        <span className="text-sm text-secondary-foreground">{f.text}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-3 border-t pt-4">
                    <h4 className="mb-2 text-sm font-bold text-foreground">{p.includes[0]}</h4>
                    <ul className="space-y-2 font-semibold">
                      {p.includes.slice(1).map((f) => (
                        <li key={f} className="flex items-center">
                          <span className="mr-3 mt-0.5 grid h-6 w-6 shrink-0 place-content-center rounded-full border border-primary bg-up/10">
                            <CheckCheck className="h-4 w-4 text-primary" />
                          </span>
                          <span className="text-sm text-secondary-foreground">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </TimelineContent>
          );
        })}
      </div>

      {children && <div className="relative z-10 mx-auto max-w-4xl">{children}</div>}
    </div>
  );
}
