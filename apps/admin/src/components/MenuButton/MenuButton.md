### **Description:**
The menu button component is used within the navbar component, specifically to toggle the mobile navbar. This component doesn’t take in any props from its parent, instead it receives its state from redux.

<br/>

### **Actions:**
| Action | Arguments | File Location | Description |
| --- | --- | --- | --- |
| toggleMenu | bool | src/actions/components/menBTNActions.js | toggles menu

<br/>

### **State:**
| Name | Type | Reducer Name | Description |
| --- | --- | --- | --- |
| toggleMenu | bool | menuBTN | if true mobile navbar is open. If false then mobile navbar is closed.

<br/>

### **Example:**

```js
import ReduxWrapper from "../../utils/ReduxWrapper";

const initialState = {
  menuBTN: {
    toggleMenu: false
  }
};

<ReduxWrapper state={initialState}>
  <MenuButton />
</ReduxWrapper>;
```

___
<br/>
<br/>