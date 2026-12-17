import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Текущая высота экранной клавиатуры (0 — скрыта).
 * Используется для нижнего отступа прокручиваемых форм, чтобы
 * последние поля и кнопки можно было прокрутить над клавиатурой.
 */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
