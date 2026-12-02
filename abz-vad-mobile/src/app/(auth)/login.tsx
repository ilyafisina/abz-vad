import { useState } from 'react';
import { StyleSheet, View, Image } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { AppText, PrimaryButton, ScreenContainer } from '@/components/common';
import { InlineError } from '@/components/feedback/States';
import { TextInput } from '@/components/forms/TextInput';
import { env } from '@/config/env';
import { loginSchema, type LoginForm } from '@/schemas/auth.schema';
import { useAuthStore } from '@/store/auth.store';
import { radius, spacing, useTheme } from '@/theme';

export default function LoginScreen() {
  const { colors } = useTheme();
  const login = useAuthStore((s) => s.login);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { username: '', password: '' } });

  const onSubmit = handleSubmit(async ({ username, password }) => {
    setServerError(null);
    try {
      await login(username.trim(), password);
      router.replace('/dashboard');
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Не удалось выполнить вход');
    }
  });

  return (
      <ScreenContainer edges={['top', 'bottom']} contentStyle={styles.content}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Image
              source={require('@/../assets/images/logo1.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>

          <AppText secondary style={{ textAlign: 'center' }}>
            Складской учёт асфальтобетонного завода
          </AppText>
        </View>

        <View style={{ gap: spacing.md }}>
          <Controller
            control={control}
            name="username"
            render={({ field }) => (
              <TextInput
                label="Логин"
                placeholder="Введите логин"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.username?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="password"
            render={({ field }) => (
              <TextInput
                label="Пароль"
                placeholder="Введите пароль"
                secure
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={() => void onSubmit()}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.password?.message}
              />
            )}
          />
          <InlineError message={serverError} />
          <PrimaryButton title="Войти" onPress={onSubmit} loading={isSubmitting} testID="login-submit" />
        </View>

        <AppText variant="caption" secondary style={{ textAlign: 'center' }}>
          Учётные записи выдаёт администратор · v{env.appVersion}
        </AppText>
        {__DEV__ ? (
          <AppText variant="caption" secondary style={{ textAlign: 'center' }}>
            Сервер: {env.apiUrl}
          </AppText>
        ) : null}
      </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { justifyContent: 'center', gap: spacing.xxl },
  brand: { alignItems: 'center', gap: spacing.sm },
  logo: { width: 288, height: 88, borderRadius: radius.lg + 8, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  logoImage: {
    width: '100%',
    height: '100%',
  },
});
