/// <reference types="expo/types" />

// Expo's own type references (incl. the react-native-web additions such as `position: 'fixed'`).
// Expo writes the same line into `expo-env.d.ts`, but that file is generated and git-ignored, so a
// fresh checkout (CI) never has it and `tsc` failed there. This committed copy makes typecheck
// independent of whether Expo has run on the machine.
