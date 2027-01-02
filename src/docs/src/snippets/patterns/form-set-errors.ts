/**
 * Asks the server whether the nickname is free, at the (change) of its field.
 */
public async checkNickname(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const nickname = input.value;
  const { free } = await findNickname(nickname);

  // The user may have typed another one since
  if (!free && input.value === nickname) {
    this.nicknameField()!.setErrors([{ name: 'taken', message: 'This nickname is taken.' }]);
  }
}
