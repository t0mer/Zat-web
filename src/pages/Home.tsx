import { ArrowRight, Zap } from 'lucide-react'
import { GitHubIcon } from '../components/ui/github-icon'
import { Link } from 'react-router'
import { buttonVariants } from '../components/ui/button'
import { GITHUB_URL } from '../components/layout/TopBar'
import { cn } from '../lib/utils'

const STEPS = [
  'P1 meter port → transmitter (ESP32 at the meter)',
  'LoRa radio link (DX-LR22 modems, 915 MHz band)',
  'Receiver (ESP32 near your WiFi)',
  'MQTT with Home Assistant discovery',
] as const

export function Home() {
  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-5">
        <p className="text-secondary text-sm font-medium">Open hardware · Apache-2.0</p>
        <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
          Your P1 smart meter, over LoRa.
        </h1>
        <p className="text-muted-foreground text-lg">
          A two-board LoRa bridge for a DSMR smart electricity meter. One ESP32 sits at the meter
          and sends every valid reading over a LoRa link. A second ESP32 near your WiFi publishes
          the readings to MQTT with Home Assistant discovery.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to="/flash" className={cn(buttonVariants({ variant: 'primary', size: 'md' }))}>
            <Zap className="h-4 w-4" aria-hidden="true" />
            Flash firmware
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'md' }))}
          >
            <GitHubIcon className="h-4 w-4" />
            View on GitHub
          </a>
        </div>
      </section>

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-xl font-semibold">
          How it works
        </h2>
        <ol className="flex flex-col gap-3">
          {STEPS.map((step, index) => (
            <li
              key={step}
              className="border-border bg-card flex items-start gap-4 rounded-2xl border p-4 shadow-sm"
            >
              <span className="bg-secondary text-secondary-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                {index + 1}
              </span>
              <span className="pt-0.5 text-sm">{step}</span>
              <ArrowRight
                className="text-muted-foreground mt-1 ml-auto hidden h-4 w-4 shrink-0 sm:block"
                aria-hidden="true"
              />
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
