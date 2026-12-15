import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { UserProvider } from '@/context/UserContext';

export default function RootLayout() {
  const stackContent = (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: Colors.background.black,
        },
        headerTintColor: Colors.text.primary,
        headerTitleStyle: {
          fontWeight: 'bold',
        },
        contentStyle: {
          backgroundColor: Colors.background.black,
        },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(onboarding)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="swingset-gate" options={{ headerShown: false }} />
      <Stack.Screen name="invite/[code]" options={{ headerShown: false }} />
      <Stack.Screen name="host/create" options={{ title: 'Create Event' }} />
      <Stack.Screen name="event/[id]/index" options={{ title: 'Event Room' }} />
      <Stack.Screen name="event/[id]/checkin" options={{ title: 'Event Check-In' }} />
      <Stack.Screen name="tv/[inviteCode]" options={{ headerShown: false }} />
    </Stack>
  );

  return (
    <SafeAreaProvider>
      <UserProvider>
        <StatusBar style="light" />
        {Platform.OS === 'ios' ? (
          <KeyboardAvoidingView
            style={{ flex: 1, backgroundColor: Colors.background.black }}
            behavior="padding"
          >
            {stackContent}
          </KeyboardAvoidingView>
        ) : (
          <View style={{ flex: 1, backgroundColor: Colors.background.black }}>
            {stackContent}
          </View>
        )}
      </UserProvider>
    </SafeAreaProvider>
  );
}
