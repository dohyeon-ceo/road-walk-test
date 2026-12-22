// 위치 작업을 가장 먼저 정의한다. 앱이 배경에서 위치 때문에 깨어날 때도 이 줄이 먼저 돈다.
import './src/recorder';

import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
