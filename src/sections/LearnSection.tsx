import { FormatName, Section } from '../components/ui'
import { useI18n } from '../i18n/i18n'
import { FORMAT_ORDER } from '../lib/formats'

export function LearnSection() {
  const { t } = useI18n()
  const l = t.learn
  const metrics: [string, string][] = [
    ['PSNR', l.psnr],
    ['SSIM', l.ssim],
    ['MSE', l.mse],
    ['ΔE', l.deltaE],
    [t.summary.ratio, l.ratio],
    [t.size.bpp, l.bpp],
  ]
  return (
    <Section id="learn" title={l.title} intro={l.intro}>
      <div className="grid gap-12 lg:grid-cols-2">
        <div>
          <h3 className="text-lg font-semibold">{l.formatsTitle}</h3>
          <dl className="mt-4 divide-y divide-line">
            {FORMAT_ORDER.map((f) => (
              <div key={f} className="grid gap-1 py-4 sm:grid-cols-[6rem_1fr] sm:gap-6">
                <dt>
                  <FormatName format={f} />
                </dt>
                <dd className="text-sm text-muted">{l[f]}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="text-lg font-semibold">{l.metricsTitle}</h3>
          <dl className="mt-4 divide-y divide-line">
            {metrics.map(([name, body]) => (
              <div key={name} className="grid gap-1 py-4 sm:grid-cols-[8rem_1fr] sm:gap-6">
                <dt className="font-semibold">{name}</dt>
                <dd className="text-sm text-muted">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Section>
  )
}
