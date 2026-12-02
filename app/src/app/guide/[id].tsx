import { router, useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { getDataSource } from '../../data';
import {
  AFFILIATE_NOTICE,
  SELLERS,
  buildSellerUrl,
  configuredTemplate,
} from '../../domain/affiliate';
import { formatDate } from '../../domain/format';
import {
  Button,
  Card,
  ErrorText,
  Heading,
  Loading,
  Muted,
  Pill,
  Screen,
  styles,
} from '../../ui/kit';
import { useLoad } from '../../ui/useLoad';

const SAFETY_NOTE =
  "Follow the guide's own steps and torque settings. If you're not sure, use a garage.";

export default function GuideScreen() {
  const { id, carId } = useLocalSearchParams<{ id: string; carId?: string }>();
  const ds = getDataSource();
  const { data, error } = useLoad(async () => {
    const [guide, parts, car] = await Promise.all([
      ds.getGuide(id),
      ds.getParts(),
      carId ? ds.getCar(carId) : Promise.resolve(null),
    ]);
    return { guide, part: parts.find((p) => p.code === guide?.partCode) ?? null, car };
  }, `${id}:${carId}`);

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { guide, part, car } = data;
  if (!guide) return <ErrorText>That guide is not available.</ErrorText>;

  const fitsFor = guide.make ? `${guide.make} ${guide.model}, ${guide.generation}` : 'Any car';

  return (
    <Screen testID="guide-screen">
      <Text style={styles.h1}>{guide.title}</Text>
      <View style={styles.row}>
        <Pill testID="guide-difficulty">{guide.difficulty}</Pill>
        <Pill tone="soft">
          about {guide.minutes >= 60 ? `${guide.minutes / 60} hrs` : `${guide.minutes} min`}
        </Pill>
      </View>

      <Card>
        <Text style={styles.strong}>Tools</Text>
        {guide.tools.map((t) => (
          <Text key={t} style={styles.body}>
            • {t}
          </Text>
        ))}
      </Card>

      <Card>
        <Text style={styles.strong}>Guide</Text>
        <Muted>
          For {fitsFor} · reviewed {formatDate(guide.reviewedOn)}
        </Muted>
        <Button
          label="Open guide"
          kind="ghost"
          icon="open-outline"
          testID="open-guide"
          onPress={() => Linking.openURL(guide.url)}
        />
        <Muted>{SAFETY_NOTE}</Muted>
      </Card>

      {part && (
        <>
          <Heading>Buy the part</Heading>
          <Card>
            <Text style={styles.body}>
              {part.label}
              {car ? ` for ${car.reg}` : ''}
            </Text>
            <View style={styles.row}>
              {SELLERS.map((s) => (
                <View key={s.id} style={styles.grow}>
                  <Button
                    label={s.name}
                    kind="ghost"
                    icon="open-outline"
                    testID={`seller-${s.id}`}
                    accessibilityHint="Opens the seller's website"
                    onPress={() =>
                      Linking.openURL(
                        buildSellerUrl(s, part.searchTerm, car, configuredTemplate(s.id)),
                      )
                    }
                  />
                </View>
              ))}
            </View>
            <Text style={styles.stamp} testID="affiliate-notice">
              {AFFILIATE_NOTICE}
            </Text>
          </Card>
        </>
      )}

      {car && (
        <Button
          label="Log this job"
          testID="log-this-job"
          onPress={() =>
            router.push({
              pathname: '/log-job',
              params: {
                carId: car.id,
                partCode: guide.partCode,
                title: part?.label ?? guide.title,
              },
            })
          }
        />
      )}
    </Screen>
  );
}
