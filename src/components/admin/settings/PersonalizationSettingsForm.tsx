"use client";

import { savePersonalizationSettingsAction } from "@/app/(admin)/admin/settings/actions";
import { Field, FormSection, ToggleRow } from "@/components/admin/FormSection";
import { useSectionForm, SettingsSectionForm, fieldError } from "@/components/admin/settings/SettingsForm";
import type { PersonalizationSettings } from "@/lib/admin/settings-defaults";

export function PersonalizationSettingsForm({ initial }: { initial: PersonalizationSettings }) {
  const form = useSectionForm(initial, savePersonalizationSettingsAction);
  const { value, setValue } = form;

  return (
    <SettingsSectionForm form={form}>
      <FormSection
        title="Master toggle"
        description="When off, no personalization data is collected, stored, or rendered anywhere on the storefront."
      >
        <ToggleRow
          label="Personalization enabled"
          checked={value.enabled}
          onChange={(checked) => setValue({ ...value, enabled: checked })}
        />
      </FormSection>

      <FormSection
        title="Recently viewed products"
        description='Stores up to the configured limit of unique products per visitor. Data merges localStorage to server on login; respects Sec-GPC and DNT headers. Admin can view a "Why this order" log.'
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.recentlyViewed.enabled}
            onChange={(checked) => setValue({ ...value, recentlyViewed: { ...value.recentlyViewed, enabled: checked } })}
          />
          <Field
            label="Maximum products"
            htmlFor="recently-viewed-limit"
            error={fieldError(form, "recentlyViewed.limit")}
          >
            <input
              id="recently-viewed-limit"
              type="number"
              min="1"
              max="24"
              className="admin-field"
              value={value.recentlyViewed.limit}
              onChange={(event) =>
                setValue({
                  ...value,
                  recentlyViewed: { ...value.recentlyViewed, limit: Number(event.target.value) },
                })
              }
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Recent searches"
        description="Remembers up to the configured limit of search queries. Stored server-side with TTL; never shown without history."
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.recentSearches.enabled}
            onChange={(checked) => setValue({ ...value, recentSearches: { ...value.recentSearches, enabled: checked } })}
          />
          <Field
            label="Maximum searches"
            htmlFor="recent-searches-limit"
            error={fieldError(form, "recentSearches.limit")}
          >
            <input
              id="recent-searches-limit"
              type="number"
              min="1"
              max="20"
              className="admin-field"
              value={value.recentSearches.limit}
              onChange={(event) =>
                setValue({
                  ...value,
                  recentSearches: { ...value.recentSearches, limit: Number(event.target.value) },
                })
              }
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Smart feed"
        description='Personalized product feed built from session events with decay, candidate scoring, MMR diversity, and seeded exploration. Opaque cursor pagination; admin can preview "Why this order" for any session.'
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.smartFeed.enabled}
            onChange={(checked) => setValue({ ...value, smartFeed: { ...value.smartFeed, enabled: checked } })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Feed size"
              htmlFor="feed-limit"
              error={fieldError(form, "smartFeed.limit")}
            >
              <input
                id="feed-limit"
                type="number"
                min="1"
                max="40"
                className="admin-field"
                value={value.smartFeed.limit}
                onChange={(event) =>
                  setValue({ ...value, smartFeed: { ...value.smartFeed, limit: Number(event.target.value) } })
                }
              />
            </Field>
            <Field
              label="Session TTL (hours)"
              htmlFor="feed-ttl"
              error={fieldError(form, "smartFeed.sessionTtlHours")}
            >
              <input
                id="feed-ttl"
                type="number"
                min="1"
                max="168"
                className="admin-field"
                value={value.smartFeed.sessionTtlHours}
                onChange={(event) =>
                  setValue({ ...value, smartFeed: { ...value.smartFeed, sessionTtlHours: Number(event.target.value) } })
                }
              />
            </Field>
            <Field
              label="Decay half-life (days)"
              htmlFor="feed-decay"
              error={fieldError(form, "smartFeed.decayHalfLifeDays")}
            >
              <input
                id="feed-decay"
                type="number"
                min="1"
                max="90"
                className="admin-field"
                value={value.smartFeed.decayHalfLifeDays}
                onChange={(event) =>
                  setValue({ ...value, smartFeed: { ...value.smartFeed, decayHalfLifeDays: Number(event.target.value) } })
                }
              />
            </Field>
            <Field
              label="Exploration %"
              htmlFor="feed-explore"
              error={fieldError(form, "smartFeed.explorationPercent")}
            >
              <input
                id="feed-explore"
                type="number"
                min="0"
                max="100"
                className="admin-field"
                value={value.smartFeed.explorationPercent}
                onChange={(event) =>
                  setValue({ ...value, smartFeed: { ...value.smartFeed, explorationPercent: Number(event.target.value) } })
                }
              />
            </Field>
            <Field
              label="Diversity lambda (MMR)"
              htmlFor="feed-lambda"
              error={fieldError(form, "smartFeed.diversityLambda")}
            >
              <input
                id="feed-lambda"
                type="number"
                min="0"
                max="1"
                step="0.1"
                className="admin-field"
                value={value.smartFeed.diversityLambda}
                onChange={(event) =>
                  setValue({ ...value, smartFeed: { ...value.smartFeed, diversityLambda: Number(event.target.value) } })
                }
              />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Product compare"
        description="Compare up to 4 products side-by-side using structured specs. Disabled by default; visitors see nothing until they add items."
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.compare.enabled}
            onChange={(checked) => setValue({ ...value, compare: { ...value.compare, enabled: checked } })}
          />
          <Field
            label="Maximum items"
            htmlFor="compare-max"
            error={fieldError(form, "compare.maxItems")}
          >
            <input
              id="compare-max"
              type="number"
              min="2"
              max="4"
              className="admin-field"
              value={value.compare.maxItems}
              onChange={(event) =>
                setValue({ ...value, compare: { ...value.compare, maxItems: Number(event.target.value) } })
              }
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Solar calculator"
        description="Roof/load based sizing with recommendations from real products, budget tiers, and quote leads. Optional tariff savings; share link expires in 30 days; results are noindex."
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.solarCalculator.enabled}
            onChange={(checked) => setValue({ ...value, solarCalculator: { ...value.solarCalculator, enabled: checked } })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Default tariff (per kWh)"
              htmlFor="calc-tariff"
              error={fieldError(form, "solarCalculator.defaultTariff")}
            >
              <input
                id="calc-tariff"
                type="number"
                min="0"
                max="1000000"
                className="admin-field"
                value={value.solarCalculator.defaultTariff}
                onChange={(event) =>
                  setValue({ ...value, solarCalculator: { ...value.solarCalculator, defaultTariff: Number(event.target.value) } })
                }
              />
            </Field>
            <Field
              label="Default backup hours"
              htmlFor="calc-backup"
              error={fieldError(form, "solarCalculator.defaultBackupHours")}
            >
              <input
                id="calc-backup"
                type="number"
                min="1"
                max="72"
                className="admin-field"
                value={value.solarCalculator.defaultBackupHours}
                onChange={(event) =>
                  setValue({ ...value, solarCalculator: { ...value.solarCalculator, defaultBackupHours: Number(event.target.value) } })
                }
              />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Quote leads"
        description="When the calculator produces a quote, the visitor can submit it as a lead (WhatsApp + email). Consent text below is shown in the submission form."
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.leads.enabled}
            onChange={(checked) => setValue({ ...value, leads: { ...value.leads, enabled: checked } })}
          />
          <Field
            label="Consent text"
            htmlFor="leads-consent"
            error={fieldError(form, "leads.consentText")}
          >
            <textarea
              id="leads-consent"
              rows={3}
              className="admin-field"
              value={value.leads.consentText}
              onChange={(event) =>
                setValue({ ...value, leads: { ...value.leads, consentText: event.target.value } })
              }
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Buying guides"
        description="Collection of articles (buying guides) with admin outlines and storefront routes. Controlled by a single toggle."
      >
        <ToggleRow
          label="Enabled"
          checked={value.guides.enabled}
          onChange={(checked) => setValue({ ...value, guides: { ...value.guides, enabled: checked } })}
        />
      </FormSection>

      <FormSection
        title="Product Q&A"
        description="Logged-in customers can ask questions on product pages; admins moderate and reply. New questions are hidden until approved."
      >
        <div className="space-y-3">
          <ToggleRow
            label="Enabled"
            checked={value.questions.enabled}
            onChange={(checked) => setValue({ ...value, questions: { ...value.questions, enabled: checked } })}
          />
          <ToggleRow
            label="Auto-publish questions"
            checked={value.questions.autoPublish}
            onChange={(checked) => setValue({ ...value, questions: { ...value.questions, autoPublish: checked } })}
          />
        </div>
      </FormSection>
    </SettingsSectionForm>
  );
}