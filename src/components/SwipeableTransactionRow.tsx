import React from 'react';
import { TouchableOpacity, type TextStyle, type ViewStyle } from 'react-native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { Text } from '@rneui/themed';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { clamp, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

type Props = {
  children: React.ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  styles: {
    swipeContainer: ViewStyle;
    leftAction: ViewStyle;
    rightAction: ViewStyle;
    actionText: TextStyle;
  };
};

function SwipeAction({
  action,
  translation,
  onPress,
  styles,
}: {
  action: 'edit' | 'delete';
  translation: SharedValue<number>;
  onPress: () => void;
  styles: Props['styles'];
}) {
  const isEdit = action === 'edit';
  const animatedStyle = useAnimatedStyle(() => {
    const distance = isEdit ? -translation.get() : translation.get();
    return { transform: [{ scale: clamp(distance / 80, 0, 1) }] };
  });

  return (
    <TouchableOpacity style={isEdit ? styles.rightAction : styles.leftAction} onPress={onPress}>
      <Animated.View style={[{ alignItems: 'center' }, animatedStyle]}>
        <MaterialIcon name={action} size={24} color="white" />
        <Text style={styles.actionText}>{isEdit ? 'Edit' : 'Delete'}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

export default function SwipeableTransactionRow({ children, onEdit, onDelete, styles }: Props) {
  return (
    <Swipeable
      containerStyle={styles.swipeContainer}
      friction={2}
      overshootRight={false}
      overshootLeft={false}
      renderRightActions={(_progress, translation, row) => (
        <SwipeAction
          action="edit"
          styles={styles}
          translation={translation}
          onPress={() => {
            row.close();
            onEdit();
          }}
        />
      )}
      renderLeftActions={(_progress, translation, row) => (
        <SwipeAction
          action="delete"
          styles={styles}
          translation={translation}
          onPress={() => {
            row.close();
            onDelete();
          }}
        />
      )}
    >
      {children}
    </Swipeable>
  );
}
