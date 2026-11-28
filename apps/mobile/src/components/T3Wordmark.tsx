import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 80.48 / 70.59;
  return (
    <Svg
      accessibilityLabel="Thread Board"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="23.76 28.71 80.48 70.59"
    >
      <ThemedPath
        d="M30.35 28.71H38.35A6.59 6.59 0 0 1 44.94 35.3V76.24A6.59 6.59 0 0 1 38.35 82.83H30.35A6.59 6.59 0 0 1 23.76 76.24V35.3A6.59 6.59 0 0 1 30.35 28.71ZM60 28.71H68A6.59 6.59 0 0 1 74.59 35.3V92.71A6.59 6.59 0 0 1 68 99.3H60A6.59 6.59 0 0 1 53.41 92.71V35.3A6.59 6.59 0 0 1 60 28.71ZM89.65 28.71H97.65A6.59 6.59 0 0 1 104.24 35.3V59.77A6.59 6.59 0 0 1 97.65 66.36H89.65A6.59 6.59 0 0 1 83.06 59.77V35.3A6.59 6.59 0 0 1 89.65 28.71Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
