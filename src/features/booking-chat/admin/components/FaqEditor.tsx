import ArrowDown from 'lucide-react-native/icons/arrow-down';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import Plus from 'lucide-react-native/icons/plus';
import Trash2 from 'lucide-react-native/icons/trash';
import { useFieldArray, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { FormField } from '@/components/shared';
import { Button, Card, Text } from '@/components/ui';
import { IconAction } from '@/features/website/components/editor/IconAction';
import { type useRevealField } from '@/hooks/useRevealField';
import { theme } from '@/lib/theme';

import { ANSWER_MAX, hasQuestion, MAX_FAQS, QUESTION_MAX } from '../logic';
import { type ChatSettingsValues } from '../settingsForm.schema';

const QUICK = ['parking', 'payment', 'late', 'advance'] as const;

export function FaqEditor({
  control,
  field,
  assistant,
}: {
  control: Control<ChatSettingsValues>;
  field: ReturnType<typeof useRevealField>;
  /** Typed questions are answered: say what the assistant answers from. */
  assistant: boolean;
}) {
  const { t } = useTranslation();
  const { fields, append, remove, move } = useFieldArray({ control, name: 'faqs' });
  const faqs = useWatch({ control, name: 'faqs' });
  const full = fields.length >= MAX_FAQS;
  const quick = QUICK.map((key) => t(`bookingChatAdmin.quick.${key}`)).filter(
    (question) => !hasQuestion(faqs, question),
  );

  return (
    <View style={styles.wrap}>
      <Text variant="cardTitle">{t('bookingChatAdmin.faqs.title')}</Text>
      {assistant ? (
        <Text variant="helper" color="textSecondary">
          {t('bookingChatAdmin.faqs.helper')}
        </Text>
      ) : null}

      {fields.map((item, index) => (
        <Card key={item.id}>
          <View style={styles.item}>
            <View style={styles.header}>
              <Text variant="label">{t('bookingChatAdmin.faqs.number', { n: index + 1 })}</Text>
              <View style={styles.actions}>
                <IconAction
                  label={t('bookingChatAdmin.faqs.moveUp', { n: index + 1 })}
                  disabled={index === 0}
                  onPress={() => move(index, index - 1)}
                  icon={ArrowUp}
                />
                <IconAction
                  label={t('bookingChatAdmin.faqs.moveDown', { n: index + 1 })}
                  disabled={index === fields.length - 1}
                  onPress={() => move(index, index + 1)}
                  icon={ArrowDown}
                />
                <IconAction
                  label={t('bookingChatAdmin.faqs.remove', { n: index + 1 })}
                  onPress={() => remove(index)}
                  icon={Trash2}
                />
              </View>
            </View>
            <View ref={field.box(`faqs.${index}.q`)}>
              <FormField
                control={control}
                name={`faqs.${index}.q`}
                inputRef={field.input(`faqs.${index}.q`)}
                label={t('bookingChatAdmin.faqs.question')}
                maxLength={QUESTION_MAX}
              />
            </View>
            <View ref={field.box(`faqs.${index}.a`)}>
              <FormField
                control={control}
                name={`faqs.${index}.a`}
                inputRef={field.input(`faqs.${index}.a`)}
                label={t('bookingChatAdmin.faqs.answer')}
                multiline
                numberOfLines={3}
                maxLength={ANSWER_MAX}
              />
            </View>
          </View>
        </Card>
      ))}

      {!full && quick.length > 0 ? (
        <View style={styles.chips}>
          {quick.map((question) => (
            <Button
              key={question}
              variant="secondary"
              size="sm"
              startIcon={Plus}
              accessibilityLabel={t('bookingChatAdmin.faqs.addQuestion', { question })}
              onPress={() => append({ q: question, a: '' }, { shouldFocus: false })}
            >
              {question}
            </Button>
          ))}
        </View>
      ) : null}

      <Button
        variant="secondary"
        startIcon={Plus}
        disabled={full}
        onPress={() => append({ q: '', a: '' }, { shouldFocus: false })}
      >
        {t('bookingChatAdmin.faqs.add')}
      </Button>
      {full ? (
        <Text variant="helper" color="textSecondary">
          {t('bookingChatAdmin.faqs.max', { max: MAX_FAQS })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: theme.spacing[12] },
  item: { gap: theme.spacing[12] },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing[8] },
});
