import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { getDataSource } from '../../data';
import { formatDate } from '../../domain/format';
import { Card, ErrorText, Loading, Muted, Pill, Screen, styles } from '../../ui/kit';
import { useLoad } from '../../ui/useLoad';

export default function GuidesScreen() {
  const ds = getDataSource();
  const { data, error } = useLoad(async () => {
    const main = (await ds.getCars()).find((c) => c.isMain) ?? null;
    return { main, guides: main ? await ds.getGuides(main.id) : [] };
  });

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { main, guides } = data;
  if (!main) {
    return (
      <Screen>
        <Muted>Add a car to see guides for it.</Muted>
      </Screen>
    );
  }

  return (
    <Screen testID="guides-screen">
      <Muted>
        Guides for your {main.make} {main.model}, and general ones. Each links to a guide we have
        reviewed.
      </Muted>
      {guides.map((g) => (
        <Pressable
          key={g.id}
          testID={`guide-${g.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/guide/${g.id}?carId=${main.id}`)}
        >
          <Card>
            <Text style={styles.strong}>{g.title}</Text>
            <View style={styles.row}>
              <Pill>{g.difficulty}</Pill>
              <Muted>
                {g.make ? `${g.model}` : 'Any car'} · reviewed {formatDate(g.reviewedOn)}
              </Muted>
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
