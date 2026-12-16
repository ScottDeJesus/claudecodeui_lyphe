import { useId } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { HEAD_PRESS } from '@/shared/constants';
import { Button, Dialog, DialogContent } from '@/shared/ui';

type CreateTaskModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

/** Rendered by TaskBoard to explain how tasks are created through chat and the TaskMaster CLI. */
export default function CreateTaskModal({ isOpen, onClose }: CreateTaskModalProps) {
  const { t } = useTranslation('tasks');
  const titleId = useId();

  return (
    <Dialog open={isOpen} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent aria-labelledby={titleId} className="w-[calc(100vw-2rem)] max-w-md">
        <div className="flex items-center gap-3 border-b border-border p-5">
          <Button variant="outline" size="icon" className={HEAD_PRESS} onClick={onClose} aria-label={t('createTask.close')} title={t('createTask.close')}>
            <ArrowLeft aria-hidden="true" />
          </Button>
          <h3 id={titleId} className="text-lg font-semibold text-foreground">{t('createTask.title')}</h3>
        </div>

        <div className="space-y-5 p-5">
          <div>
            <h4 className="mb-1.5 font-medium text-foreground">{t('createTask.askTitle')}</h4>
            <p className="text-sm text-muted-foreground">{t('createTask.askDescription')}</p>
          </div>

          <div className="rounded-lg border border-border bg-secondary p-3">
            <p className="mb-1 text-xs font-medium text-ink-faint">{t('createTask.exampleLabel')}</p>
            <p className="font-mono text-sm text-foreground">{t('createTask.example')}</p>
          </div>

          <a
            href="https://github.com/eyaltoledano/claude-task-master/blob/main/docs/examples.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-medium text-primary underline underline-offset-4"
          >
            {t('createTask.docsLink')}
          </a>

          <Button variant="outline" className="w-full" onClick={onClose}>
            {t('createTask.dismiss')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
