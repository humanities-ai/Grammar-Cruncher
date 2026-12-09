import React from "react";
import { BrowserRouter as Router, Route, Switch } from "react-router-dom";
import RouteContainer from "./RouteContainer";

// ############### LAYOUTS ###############
import MainLayout from "../layout/MainLayout";
import NoLayout from "../layout/NoLayout";

// ############### PAGES > ASSIGNMENTS ###############
import Assignments from "../pages/assignments/Assignments";
import AddAssignment from "../pages/assignments/AddAssignment";
import EditAssignment from "../pages/assignments/EditAssignment";

// ############### PAGES > COURSES ###############
import Courses from "../pages/courses/Courses";
import AddCourse from "../pages/courses/AddCourse";
import EditCourse from "../pages/courses/EditCourse";

// ############### PAGES > DASHBOARD ###############
import Dashboard from "../pages/dashboard/Dashboard";

// ############### PAGES > DICTIONARY ###############
import AddWord from "../pages/dictionary/AddWord";
import BulkAddWords from "../pages/dictionary/BulkAddWords";
import EditWord from "../pages/dictionary/EditWord";
import Dictionary from "../pages/dictionary/Dictionary";
import ViewWord from "../pages/dictionary/ViewWord";

// ############### PAGES > ERROR ###############
import NotFound from "../pages/error/NotFound";

// ############### PAGES > MODULE ###############
import AddModule from "../pages/modules/AddModule";
import EditModule from "../pages/modules/EditModule";
import Modules from "../pages/modules/Modules";

// ############### PAGES > SECTIONS ###############
import AddSection from "../pages/sections/AddSection";
import EditSection from "../pages/sections/EditSection";
import Sections from "../pages/sections/Sections";

// ############### PAGES > VOCAB LIST ###############
import VocabList from "../pages/vocabList/VocabList";
import AddVocabList from "../pages/vocabList/AddVocabList";
import ConfigVocabList from "../pages/vocabList/ConfigVocabList";
import EditVocabList from "../pages/vocabList/EditVocabList";

const Index = () => (
  <Router>
    <Switch>
      <RouteContainer
        exact
        path="/admin"
        layout={MainLayout}
        component={Dashboard}
      />

      <Route
        path="/admin/dictionary"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={Dictionary}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddWord}
            />
            <RouteContainer
              exact
              path={`${path}/bulk`}
              layout={MainLayout}
              component={BulkAddWords}
            />
            <RouteContainer
              exact
              path={`${path}/edit/:spelling`}
              layout={MainLayout}
              component={EditWord}
            />
            <RouteContainer
              exact
              path={`${path}/view/:spelling`}
              layout={MainLayout}
              component={ViewWord}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <Route
        path="/admin/courses"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={Courses}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddCourse}
            />
            <RouteContainer
              exact
              path={`${path}/edit/:id`}
              layout={MainLayout}
              component={EditCourse}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <Route
        path="/admin/modules"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={Modules}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddModule}
            />
            <RouteContainer
              exact
              path={`${path}/edit/:id`}
              layout={MainLayout}
              component={EditModule}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <Route
        path="/admin/sections"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={Sections}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddSection}
            />
            <RouteContainer
              exact
              path={`${path}/edit/:id`}
              layout={MainLayout}
              component={EditSection}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <Route
        path="/admin/vocablist"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={VocabList}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddVocabList}
            />
            <RouteContainer
              exact
              path={`${path}/config`}
              layout={MainLayout}
              component={ConfigVocabList}
            />
            <RouteContainer
              exact
              path={`${path}/edit`}
              layout={MainLayout}
              component={EditVocabList}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <Route
        path="/admin/assignments"
        render={({ match: { path } }) => (
          <Switch>
            <RouteContainer
              exact
              path={`${path}`}
              layout={MainLayout}
              component={Assignments}
            />
            <RouteContainer
              exact
              path={`${path}/add`}
              layout={MainLayout}
              component={AddAssignment}
            />
            <RouteContainer
              exact
              path={`${path}/edit`}
              layout={MainLayout}
              component={EditAssignment}
            />
            <RouteContainer component={NotFound} layout={NoLayout} />
          </Switch>
        )}
      />

      <RouteContainer component={NotFound} layout={NoLayout} />
    </Switch>
  </Router>
);

export default Index;
