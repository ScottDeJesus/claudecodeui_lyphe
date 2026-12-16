import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { WizardStep } from '@/shared/types';

type WizardProgressProps = {
  step: WizardStep;
};

/**
 * Rendered by ProjectCreationWizard to show which of its two steps is active. The steps are a list, and the current
 * one is said three ways: `aria-current="step"` on its item, a ring around its marker, and the marker's fill. Below
 * `sm` a step's name is not drawn, and is still read out.
 */
export default function WizardProgress({ step }: WizardProgressProps) {
  const { t } = useTranslation();
  const steps: WizardStep[] = [1, 2];

  return (
    <div className="px-6 pb-2 pt-4">
      <ol className="m-0 flex list-none items-center justify-between p-0">
        {steps.map((currentStep) => (
          <Fragment key={currentStep}>
            <li className="flex items-center gap-2" aria-current={currentStep === step ? 'step' : undefined}>
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                  currentStep < step
                    ? 'bg-[var(--pos-dot)] text-background'
                    : currentStep === step
                      ? 'bg-primary text-primary-foreground outline outline-2 outline-offset-2 outline-primary'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {currentStep < step ? <Check className="h-4 w-4" /> : currentStep}
              </div>
              <span className="sr-only text-sm font-medium text-foreground sm:not-sr-only">
                {currentStep === 1
                  ? t('projectWizard.steps.configure')
                  : t('projectWizard.steps.confirm')}
              </span>
            </li>

            {currentStep < 2 && (
              <li
                aria-hidden="true"
                className={`mx-2 h-1 flex-1 rounded ${
                  currentStep < step ? 'bg-[var(--pos-dot)]' : 'bg-muted'
                }`}
              />
            )}
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
