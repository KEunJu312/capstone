"use client";

import { Button, type ButtonProps } from "@astryxdesign/core/Button";

export default function ActionButton(props: ButtonProps) {
  // Keep native form blocking as well as Astryx's accessible disabled state.
  return <Button {...props} {...{ disabled: props.isDisabled || props.isLoading }} />;
}
