### **Description:**
The nav link component is used to render each global navigation item for both desktop and mobile. This component takes three props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| icon | string | yes | The font awesome icon that gets rendered next to the nav text |
| path | string | yes | the url path |
| text | string | yes | the url text (page name) |

<br/>

### **Example:**
```js
import { BrowserRouter as Router } from "react-router-dom";
<Router>
  <NavItem icon="home" path="#" text="Home" />
</Router>
```
___
<br/>
<br/>
